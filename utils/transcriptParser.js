/**
 * utils/transcriptParser.js
 * 
 * Purpose: Scrapes and parses the FAST FLEX transcript DOM to extract course names, credits, and grades.
 * Architecture: ES6 Module. Pure DOM scraping. No UI manipulation.
 */

/**
 * Helper to safely extract text from a DOM element.
 * @param {Element} element - The DOM element
 * @returns {string} Cleaned text
 */
function safeGetText(element) {
    if (!element) return '';
    return (element.textContent || element.innerText || '').trim();
}

/**
 * Helper to safely parse strings into Floats, defaulting to 0 if invalid.
 */
function safeParseFloat(str) {
    const parsed = parseFloat(str);
    return isNaN(parsed) ? 0.0 : parsed;
}

/**
 * Helper to safely parse strings into Integers.
 */
function safeParseInt(str) {
    const parsed = parseInt(str, 10);
    return isNaN(parsed) ? 0 : parsed;
}

/**
 * A resilient async waiter that looks for specific DOM selectors.
 * Uses a combination of polling and DOM checks to handle SPAs (Single Page Applications) like FLEX.
 * 
 * @param {Array<string>} selectors - Array of CSS selectors to try (e.g. ['.transcript-table', 'table.table-bordered'])
 * @param {number} timeout - Max wait time in ms
 * @returns {Promise<Element[]>} Resolves with array of found elements or empty array if timed out.
 */
async function waitForElements(selectors, timeout = 5000) {
    console.log(`[Transcript Parser] Waiting for elements matching: ${selectors.join(', ')}`);
    const startTime = Date.now();

    return new Promise((resolve) => {
        // First check if it's already there
        for (let sel of selectors) {
            const elements = Array.from(document.querySelectorAll(sel));
            if (elements.length > 0) {
                console.debug(`[Transcript Parser] Found target immediately with selector: ${sel}`);
                return resolve(elements);
            }
        }

        // Setup MutationObserver to watch the DOM for dynamically loaded content
        const observer = new MutationObserver((mutations, obs) => {
            for (let sel of selectors) {
                const elements = Array.from(document.querySelectorAll(sel));
                if (elements.length > 0) {
                    obs.disconnect(); // Stop observing once we find it
                    console.debug(`[Transcript Parser] Found target via MutationObserver with selector: ${sel}`);
                    return resolve(elements);
                }
            }
            
            // Timeout check inside observer
            if (Date.now() - startTime > timeout) {
                obs.disconnect();
                console.warn(`[Transcript Parser] Timeout reached (${timeout}ms) while waiting for table.`);
                resolve([]);
            }
        });

        observer.observe(document.body, { childList: true, subtree: true });

        // Backup polling fallback just in case MutationObserver misses deep shadow dom changes
        const pollInterval = setInterval(() => {
            for (let sel of selectors) {
                const elements = Array.from(document.querySelectorAll(sel));
                if (elements.length > 0) {
                    clearInterval(pollInterval);
                    observer.disconnect();
                    console.debug(`[Transcript Parser] Found target via polling with selector: ${sel}`);
                    return resolve(elements);
                }
            }

            if (Date.now() - startTime > timeout) {
                clearInterval(pollInterval);
                observer.disconnect();
                console.warn(`[Transcript Parser] Polling timeout reached (${timeout}ms).`);
                resolve([]);
            }
        }, 500);
    });
}

/**
 * The master extraction function.
 * Waits for the transcript to render, then safely parses course by course.
 * 
 * @returns {Promise<Object>} A structured JSON payload of the student's history.
 */
export async function extractTranscriptData() {
    const extractionResult = {
        semesters: [],
        courses: [],
        cgpa: 0.00,
        totalCredits: 0
    };

    try {
        console.log("[Transcript Parser] Initiating transcript extraction...");

        // FLEX often uses generic Bootstrap classes for tables. We use fallbacks.
        const tableSelectors = [
            '#transcriptTable', 
            '.transcript-table', 
            'table.table-striped.table-bordered', 
            'table' // Extreme fallback: look at all tables and identify the right one by headers
        ];

        const tables = await waitForElements(tableSelectors, 6000);
        
        if (tables.length === 0) {
            console.error("[Transcript Parser] Extraction Failed: Could not locate any transcript tables on screen.");
            return extractionResult;
        }

        // Search through tables to find the one that actually contains transcript headers
        let targetTable = null;
        for (let table of tables) {
            const tableText = safeGetText(table).toLowerCase();
            if (tableText.includes('course') && (tableText.includes('cr. hrs') || tableText.includes('credit') || tableText.includes('grade'))) {
                targetTable = table;
                break;
            }
        }

        if (!targetTable) {
            console.error("[Transcript Parser] Extraction Failed: Tables found, but none contained standard transcript header keywords (Course, Grade, Credits).");
            return extractionResult;
        }

        console.debug("[Transcript Parser] Valid transcript table identified.");

        // STEP 1: Find all semester containers (wrapper elements that contain a semester's courses)
        // Try multiple selector patterns to find semester containers across different FLEX layouts
        let semesterContainers = [];
        const containerSelectors = [
            '.semester-container', '.semester-card', '.semester-block',  // common custom classes
            '.card', '.panel', '.well',                                   // Bootstrap containers
            '[data-semester]', '[data-sem]',                              // data attributes
            '.accordion-section', '.accordion-item'                       // accordion layouts
        ];

        for (const selector of containerSelectors) {
            semesterContainers = Array.from(targetTable.querySelectorAll(selector));
            if (semesterContainers.length > 0) {
                console.debug(`[Transcript Parser] Found semester containers using selector: ${selector} (${semesterContainers.length} containers)`);
                break; // Use first selector that finds containers
            }
        }

        // FALLBACK: If no semester containers found, assume the table itself is the single container
        if (semesterContainers.length === 0) {
            console.debug('[Transcript Parser] No dedicated semester containers found, treating entire table as single container');
            semesterContainers = [targetTable];
        }

        console.log(`[Transcript Parser] Total semester containers found: ${semesterContainers.length}`);

        // STEP 2: Extract courses from ALL semester containers (but in DOM order, so last is most recent)
        for (let cIdx = 0; cIdx < semesterContainers.length; cIdx++) {
            const container = semesterContainers[cIdx];
            const rows = Array.from(container.querySelectorAll('tr'));
            
            if (rows.length === 0) continue; // Skip empty containers
            
            let currentSemester = null;
            const semesterCoursesMap = {}; // Track courses by semester name

            // Parse rows from this specific container
            for (let i = 0; i < rows.length; i++) {
                const row = rows[i];
                const cells = Array.from(row.querySelectorAll('th, td'));
                
                if (cells.length === 0) continue;

                // Detect Semester Separator headers (usually a single column spanning across, e.g., "Fall 2022")
                // CRITICAL: Detect ALL semester headers (not just first one)
                // This ensures multi-semester flat tables are parsed correctly
                if (cells.length === 1 || (cells[0].colSpan > 2 && safeGetText(cells[0]).length > 4)) {
                    const headerText = safeGetText(cells[0]);
                    // Extremely heuristic check to ignore table titles vs actual semester block headers
                    if (headerText.toLowerCase().includes('fall') || headerText.toLowerCase().includes('spring') || headerText.toLowerCase().includes('summer') || headerText.match(/20\d{2}/)) {
                        currentSemester = headerText;
                        if (!semesterCoursesMap[currentSemester]) {
                            semesterCoursesMap[currentSemester] = [];
                        }
                        console.debug(`[Transcript Parser] Detected semester in container ${cIdx}: ${currentSemester}`);
                    }
                    continue;
                }

                // At this point, we assume it's a standard course row.
                const cellTexts = cells.map(safeGetText);
                
                // Skip header rows like ["Course Code", "Title", "Cr. Hrs", "Grade"]
                if (cellTexts.join(' ').toLowerCase().includes('course code')) continue;

                // If we don't have enough columns, skip
                if (cellTexts.length < 4) continue;

                // Mapping heuristic (adjust indices based on manual inspection if FLEX updates)
                // Default assumed format for FAST FLEX:
                // 0: SR# | 1: Code | 2: Title | 3: Cr. Hrs | 4: Grade 
                
                // We use fallback indices trying to locate the Grade (usually a single or double letter like B+ or A)
                let gradeIndex = 4;
                let creditIndex = 3;

                // If index 4 isn't a valid grade format, scan for it to adapt securely
                for (let j = 0; j < cellTexts.length; j++) {
                    const text = cellTexts[j];
                    if (/^[A-DF][+-]?$/.test(text) || text === 'W' || text === 'I') {
                        gradeIndex = j;
                        creditIndex = j - 1; // Credits usually sit right behind grades
                        break;
                    }
                }

                const courseCode = cellTexts[1] || `UNK-${Date.now()}`;
                const courseTitle = cellTexts[2] || "Unknown Course";
                const creditHours = safeParseInt(cellTexts[creditIndex]);
                const grade = cellTexts[gradeIndex] ? cellTexts[gradeIndex].toUpperCase() : 'N/A';

                if (creditHours === 0 && grade === 'N/A') {
                    continue; // likely a spacer or unrecognized row
                }

                // Add course to current semester (or skip if no semester detected yet)
                if (currentSemester) {
                    const courseObj = {
                        semester: currentSemester,
                        code: courseCode,
                        title: courseTitle,
                        credits: creditHours,
                        grade: grade
                    };
                    semesterCoursesMap[currentSemester].push(courseObj);
                    console.debug(`[Transcript Parser] Parsed: ${courseCode} | ${courseTitle} | Cr: ${creditHours} | Grade: ${grade}`);
                }
            }

            // STEP 3: Add all semesters from this container to result (preserving DOM order)
            // CRITICAL: Semesters added in order = oldest first, newest last
            for (const semName in semesterCoursesMap) {
                if (semesterCoursesMap.hasOwnProperty(semName)) {
                    const courses = semesterCoursesMap[semName];
                    if (courses.length > 0) {
                        extractionResult.semesters.push({
                            name: semName,
                            courses: courses
                        });
                        extractionResult.courses.push(...courses);
                        console.debug(`[Transcript Parser] Added semester "${semName}" with ${courses.length} courses`);
                    }
                }
            }
        }

        console.log(`[Transcript Parser] Total semesters extracted: ${extractionResult.semesters.length}`);

        // --- Fetch CGPA and Total Credits ---
        // IMPORTANT: We scan ALL elements and take the LAST CGPA value found.
        // FAST FLEX shows a per-semester CGPA after each semester block, then a
        // final cumulative CGPA at the bottom of the transcript. The last match
        // is always the overall/cumulative CGPA — NOT the first semester's CGPA.
        const summaryBoxes = Array.from(document.querySelectorAll('.summary, .well, .alert, span, p, div, td, th, b, strong'));
        let lastCgpa = 0;
        let lastTotalCredits = 0;
        for (let box of summaryBoxes) {
            const text = safeGetText(box).toLowerCase();

            // E.g. "cgpa: 3.42" — keep overwriting so the last (overall) value wins
            if (text.includes('cgpa')) {
                const match = text.match(/cgpa[\s:]*([0-4]\.\d+)/i);
                if (match) lastCgpa = safeParseFloat(match[1]);
            }

            // E.g. "earned credits: 120" — last value wins
            if (text.includes('credits') || text.includes('cr. hrs')) {
                const match = text.match(/(?:total|earned) (?:credits|cr\. hrs)[\s:]*(\d+)/i);
                if (match) lastTotalCredits = safeParseInt(match[1]);
            }
        }
        extractionResult.cgpa = lastCgpa;
        extractionResult.totalCredits = lastTotalCredits;

        console.log(`[Transcript Parser] Extraction Complete. Total Courses parsed: ${extractionResult.courses.length}`);
        
    } catch (e) {
        console.error("[Transcript Parser] CRITICAL extraction failure:", e);
    }

    return extractionResult;
}