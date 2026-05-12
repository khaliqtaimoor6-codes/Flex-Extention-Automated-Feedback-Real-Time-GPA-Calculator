/**
 * gpaScanner.js  — LIVE VERSION
 *
 * Runs on the FAST Flex transcript page.
 * • Scans the transcript table once on load.
 * • Watches for DOM mutations (AJAX grade updates) and rescans automatically.
 * • Broadcasts a "gpaSnapshotUpdated" message to the background each time
 *   new data is stored, so the GPA preview page refreshes in real-time.
 *
 * Season ordering: Spring < Summer < Fall  (within the same year)
 */

(function initGpaScanner() {
    'use strict';

    var GPA_SNAPSHOT_KEY = 'ff_gpa_live_snapshot';
    var SCAN_TIMEOUT_MS  = 8000;
    var RESCAN_DEBOUNCE  = 1200;   // ms to wait after a DOM change before rescanning
    var PERIODIC_MS      = 30000;  // rescan every 30 s in case mutations are missed

    var lastSnapshotHash = '';     // used to skip re-broadcast when data hasn't changed
    var debounceTimer    = null;
    var periodicTimer    = null;
    var mutationObserver = null;

    // ── Season helpers removed ───────────────────────────────────────────────
    // The FAST FLEX transcript is always rendered oldest-to-newest, top-to-bottom.
    // Semester selection relies solely on DOM position (last = most recent).
    // No name-based date comparison is needed or used.

    // ── DOM helpers ─────────────────────────────────────────────────────────
    function safeGetText(el) {
        if (!el) return '';
        return (el.textContent || el.innerText || '').trim();
    }

    function safeParseFloat(v) { var p = parseFloat(v); return isNaN(p) ? 0.0 : p; }
    function safeParseInt(v)   { var p = parseInt(v, 10); return isNaN(p) ? 0 : p; }

    function isRealGrade(grade) {
        if (!grade) return false;
        var g = grade.trim().toUpperCase();
        return /^[A-DF][+-]?$/.test(g) || g === 'W' || g === 'I';
    }

    // ── DOM polling ──────────────────────────────────────────────────────────
    function waitForElements(selectors, timeout) {
        timeout = (typeof timeout === 'number') ? timeout : SCAN_TIMEOUT_MS;
        return new Promise(function (resolve) {
            var start = Date.now();

            function findNow() {
                for (var i = 0; i < selectors.length; i++) {
                    var els = Array.from(document.querySelectorAll(selectors[i]));
                    if (els.length > 0) return els;
                }
                return [];
            }

            var immediate = findNow();
            if (immediate.length > 0) { resolve(immediate); return; }

            var timer;
            var observer = new MutationObserver(function (mutations, obs) {
                var found = findNow();
                if (found.length > 0) {
                    obs.disconnect(); clearInterval(timer); resolve(found);
                } else if (Date.now() - start > timeout) {
                    obs.disconnect(); clearInterval(timer); resolve([]);
                }
            });
            observer.observe(document.body, { childList: true, subtree: true });

            timer = setInterval(function () {
                var found = findNow();
                if (found.length > 0) {
                    clearInterval(timer); observer.disconnect(); resolve(found);
                } else if (Date.now() - start > timeout) {
                    clearInterval(timer); observer.disconnect(); resolve([]);
                }
            }, 400);
        });
    }

    // ── Transcript parsing ───────────────────────────────────────────────────
    // REVISED: Extract courses from semester containers, ensuring the LAST one is treated as current.
    // This fixes the bug where courses from the FIRST semester were being shown instead of the LAST.
    function parseTranscriptTable(table) {
        console.log('[GPA Scanner] parseTranscriptTable() called with table:', table);
        
        var result = { semesters: [], cgpa: 0.0, totalCredits: 0 };

        // STEP 1: Find all semester containers (wrapper elements that contain a semester's courses)
        // Try multiple selector patterns to find semester containers across different FLEX layouts
        var semesterContainers = [];
        var containerSelectors = [
            '.semester-container', '.semester-card', '.semester-block',  // common custom classes
            '.card', '.panel', '.well',                                   // Bootstrap containers
            '[data-semester]', '[data-sem]',                              // data attributes
            '.accordion-section', '.accordion-item'                       // accordion layouts
        ];

        for (var selIdx = 0; selIdx < containerSelectors.length; selIdx++) {
            var containers = Array.from(table.querySelectorAll(containerSelectors[selIdx]));
            if (containers.length > 0) {
                console.log('[GPA Scanner] Found semester containers using selector: ' + containerSelectors[selIdx] + ' (' + containers.length + ' containers)');
                semesterContainers = containers;
                break; // Use first selector that finds containers
            }
        }

        // FALLBACK: If no semester containers found, assume the table itself is the single container
        if (semesterContainers.length === 0) {
            console.log('[GPA Scanner] No dedicated semester containers found, treating entire table as single container');
            semesterContainers = [table];
        }

        console.log('[GPA Scanner] Total semester containers found:', semesterContainers.length);

        // STEP 2: Extract courses from ALL semester containers (but in DOM order, so last is most recent)
        for (var cIdx = 0; cIdx < semesterContainers.length; cIdx++) {
            var container = semesterContainers[cIdx];
            var rows = Array.from(container.querySelectorAll('tr'));
            
            if (rows.length === 0) continue; // Skip empty containers
            
            var currentSemName = null;
            var semesterCoursesMap = {}; // Track courses by semester name

            // Parse rows from this specific container
            for (var i = 0; i < rows.length; i++) {
                var row   = rows[i];
                var cells = Array.from(row.querySelectorAll('th, td'));
                if (cells.length === 0) continue;

                var isSemesterHeader =
                    cells.length === 1 ||
                    (cells[0].colSpan > 2 && safeGetText(cells[0]).length > 4);

                // CRITICAL: Detect ALL semester headers (not just first one)
                // This ensures multi-semester flat tables are parsed correctly
                if (isSemesterHeader) {
                    var hdr = safeGetText(cells[0]);
                    var hasSeasonWord = /fall|spring|summer/i.test(hdr);
                    var hasYear       = /20\d{2}/.test(hdr);
                    if (hasSeasonWord || hasYear) {
                        currentSemName = hdr;
                        if (!semesterCoursesMap[currentSemName]) {
                            semesterCoursesMap[currentSemName] = [];
                        }
                        console.log('[GPA Scanner] Detected semester in container ' + cIdx + ': ' + currentSemName);
                    }
                    continue;
                }

                var cellTexts = cells.map(safeGetText);
                if (cellTexts.join(' ').toLowerCase().indexOf('course code') !== -1) continue;
                if (cellTexts.length < 3) continue;

                var gradeIndex  = 4;
                var creditIndex = 3;

                for (var j = 0; j < cellTexts.length; j++) {
                    var t = cellTexts[j].trim().toUpperCase();
                    if (/^[A-DF][+-]?$/.test(t) || t === 'W' || t === 'I') {
                        gradeIndex  = j;
                        creditIndex = j - 1;
                        break;
                    }
                }

                var rawGrade   = (cellTexts[gradeIndex] || '').trim().toUpperCase();
                var grade      = isRealGrade(rawGrade) ? rawGrade : 'N/A';
                var credits    = safeParseInt(cellTexts[creditIndex]);
                var courseCode = cellTexts[1] || ('UNK-' + i);
                var courseTitle = cellTexts[2] || 'Unknown Course';

                if (credits === 0 && grade === 'N/A') continue;

                // Add course to current semester (or skip if no semester detected yet)
                if (currentSemName) {
                    semesterCoursesMap[currentSemName].push({
                        code:     courseCode,
                        title:    courseTitle,
                        credits:  credits,
                        grade:    grade,
                        semester: currentSemName
                    });
                }
            }

            // STEP 3: Add all semesters from this container to result (preserving DOM order)
            // CRITICAL: Semesters added in order = oldest first, newest last
            for (var semName in semesterCoursesMap) {
                if (semesterCoursesMap.hasOwnProperty(semName)) {
                    var courses = semesterCoursesMap[semName];
                    if (courses.length > 0) {
                        result.semesters.push({
                            name: semName,
                            courses: courses
                        });
                        console.log('[GPA Scanner] Added semester "' + semName + '" with ' + courses.length + ' courses');
                    }
                }
            }
        }

        console.log('[GPA Scanner] Total semesters extracted:', result.semesters.length);

        // ── Read CGPA from page summary ──────────────────────────────────
        // IMPORTANT: We scan ALL elements and take the LAST CGPA value found,
        // because FAST FLEX shows per-semester CGPA rows before the overall CGPA.
        // The last "cgpa" entry in the DOM is the cumulative overall CGPA.
        var summaryEls = Array.from(document.querySelectorAll(
            '.summary,.well,.alert,td,th,span,p,b,strong'
        ));
        var lastCgpa = 0;
        var lastTotalCredits = 0;
        for (var k = 0; k < summaryEls.length; k++) {
            var txt = safeGetText(summaryEls[k]).toLowerCase();
            if (txt.indexOf('cgpa') !== -1) {
                var m = txt.match(/cgpa[\s:]*([0-4]\.\d{1,2})/i);
                if (m) { lastCgpa = safeParseFloat(m[1]); } // keep updating — last one wins
            }
            if (txt.indexOf('credit') !== -1 || txt.indexOf('cr. hrs') !== -1) {
                var m2 = txt.match(/(?:total|earned|passed)[\s\w]*(?:credit|cr\.?\s*hrs?)[\s:]*(\d+)/i);
                if (m2) { lastTotalCredits = safeParseInt(m2[1]); } // last one wins
            }
        }
        result.cgpa         = lastCgpa;
        result.totalCredits = lastTotalCredits;

        return result;
    }

    // ── Current-semester selection ────────────────────────────────────────────
    // The FAST FLEX transcript page renders semesters oldest-to-newest, top-to-bottom.
    // Parsing rows in DOM order therefore fills semesters[] oldest-first.
    // Selecting the LAST element always gives the most recent (current) semester.
    function detectCurrentSemester(semesters) {
        console.log("[GPA] Detecting latest semester...");
        console.log("[GPA DEBUG] Raw semesters object:", semesters);

        if (!Array.isArray(semesters) || semesters.length === 0) {
            console.log("[GPA] No semesters found.");
            return null;
        }

        // Debug: Log each semester structure
        semesters.forEach(function (sem, index) {
            console.log("[GPA DEBUG] Semester " + index + ":", sem);
        });

        console.log("[GPA] Total semesters received:", semesters.length);

        // DO NOT filter aggressively. Simply select the LAST one.
        // The parser should have already created valid structures.
        if (semesters.length === 0) {
            console.log("[GPA] No semesters found.");
            return null;
        }

        // Select the LAST semester (most recent in DOM order)
        var latestSemester = semesters[semesters.length - 1];

        console.log("[GPA] Selected latest semester:", latestSemester);
        console.log("[GPA] Latest semester name:", latestSemester?.name);
        console.log("[GPA] Latest semester courses:", latestSemester?.courses);
        console.log("[GPA] Number of courses:", (latestSemester?.courses || []).length);

        return latestSemester;
    }

    function locateTranscriptTable() {
        console.log('[GPA Scanner] Searching for transcript table with selectors: #transcriptTable, .transcript-table, table.table-striped.table-bordered, table');
        
        return waitForElements(
            ['#transcriptTable', '.transcript-table', 'table.table-striped.table-bordered', 'table'],
            SCAN_TIMEOUT_MS
        ).then(function (tables) {
            console.log('[GPA Scanner] Found ' + (tables ? tables.length : 0) + ' tables');
            
            if (!tables || tables.length === 0) {
                console.warn('[GPA Scanner] No tables found at all on this page');
                return null;
            }
            
            for (var i = 0; i < tables.length; i++) {
                var txt = safeGetText(tables[i]).toLowerCase();
                console.log('[GPA Scanner] Table ' + i + ': ' + txt.substring(0, 100) + '...');
                
                if (txt.indexOf('course') !== -1 &&
                    (txt.indexOf('cr. hrs') !== -1 || txt.indexOf('credit') !== -1 || txt.indexOf('grade') !== -1)) {
                    console.log('[GPA Scanner] ✓ Table ' + i + ' matches transcript table pattern');
                    return tables[i];
                }
            }
            
            console.warn('[GPA Scanner] No table matched transcript pattern (needs: course + (cr.hrs OR credit OR grade))');
            return null;
        });
    }

    // ── Lightweight hash to detect real changes ──────────────────────────────
    function snapshotHash(snapshot) {
        try {
            var sems = (snapshot.transcript && snapshot.transcript.semesters) || [];
            var grades = sems.map(function (s) {
                // Handle both .courses and alternative property names
                var courses = s.courses || s.subjects || s.rows || s.entries || [];
                return s.name + ':' + courses.map(function (c) {
                    return c.code + '=' + c.grade;
                }).join(',');
            }).join('|');
            return grades + '|cgpa=' + (snapshot.transcript && snapshot.transcript.cgpa);
        } catch (e) { return ''; }
    }

    // ── Core scan-and-store ──────────────────────────────────────────────────
    async function captureAndStoreSnapshot() {
        console.log('[GPA Scanner] captureAndStoreSnapshot() called');
        
        var table = await locateTranscriptTable();
        if (!table) {
            console.warn('[GPA Scanner] No transcript table found on this page');
            return { ok: false, reason: 'No transcript table found on this page.' };
        }

        console.log('[GPA Scanner] Transcript table found:', table);

        var parsed          = parseTranscriptTable(table);
        console.log('[GPA Scanner] Parsed transcript:', parsed);
        console.log('[GPA Scanner] Parsed semesters:', parsed.semesters);
        
        var currentSemester = detectCurrentSemester(parsed.semesters);
        console.log('[GPA Scanner] Detected current semester:', currentSemester);

        var snapshot = {
            sourceUrl:       location.href,
            capturedAt:      new Date().toISOString(),
            transcript:      parsed,
            currentSemester: currentSemester
        };

        console.log('[GPA Scanner] Snapshot to be stored:', snapshot);

        var hash = snapshotHash(snapshot);
        var dataChanged = (hash !== lastSnapshotHash);
        lastSnapshotHash = hash;

        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
            console.log('[GPA Scanner] Storing snapshot to chrome.storage.local with key:', GPA_SNAPSHOT_KEY);
            await chrome.storage.local.set({ [GPA_SNAPSHOT_KEY]: snapshot });
            console.log('[GPA Scanner] ✓ Snapshot stored successfully');

            // ── Notify the preview page (and background) only when data changed ──
            if (dataChanged) {
                try {
                    chrome.runtime.sendMessage({
                        action:      'gpaSnapshotUpdated',
                        capturedAt:  snapshot.capturedAt,
                        cgpa:        parsed.cgpa,
                        semesters:   parsed.semesters.length,
                        currentSem:  (currentSemester && currentSemester.name) || null
                    });
                } catch (e) { /* preview page not open — safe to ignore */ }
            }
        }

        var currentCourseCount = currentSemester && currentSemester.courses ? currentSemester.courses.length : 0;
        var inProgressCount    = currentSemester && currentSemester.courses
            ? currentSemester.courses.filter(function (c) { return c.grade === 'N/A'; }).length
            : 0;

        console.log(
            '[GPA Scanner] ' + (dataChanged ? 'UPDATED' : 'unchanged') +
            ' | Semesters:', parsed.semesters.length,
            '| Current:', (currentSemester && currentSemester.name) || 'none',
            '| In-progress:', inProgressCount + '/' + currentCourseCount,
            '| CGPA:', parsed.cgpa
        );
        
        console.log('[GPA Scanner] Final snapshot.currentSemester:', currentSemester);
        console.log('[GPA Scanner] Snapshot about to be stored:', snapshot);

        return {
            ok:              true,
            changed:         dataChanged,
            semesters:       parsed.semesters.length,
            currentSemester: (currentSemester && currentSemester.name) || null,
            courses:         currentCourseCount,
            inProgress:      inProgressCount,
            cgpa:            parsed.cgpa,
            totalCredits:    parsed.totalCredits
        };
    }

    // ── Debounced rescan (triggered by DOM mutations) ────────────────────────
    function scheduledRescan(source) {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(function () {
            console.log('[GPA Scanner] Rescanning — triggered by: ' + source);
            captureAndStoreSnapshot().catch(function (e) {
                console.warn('[GPA Scanner] Rescan error:', e);
            });
        }, RESCAN_DEBOUNCE);
    }

    // ── MutationObserver watching the transcript table area ──────────────────
    function startLiveWatcher() {
        if (mutationObserver) return; // already watching

        // Watch the table container or body if table not yet found
        var target = document.querySelector(
            '#transcriptTable, .transcript-table, table.table-striped.table-bordered'
        ) || document.body;

        mutationObserver = new MutationObserver(function (mutations) {
            for (var i = 0; i < mutations.length; i++) {
                var m = mutations[i];
                // Only care about changes to text / child nodes (grade cell updates)
                if (m.type === 'childList' || m.type === 'characterData') {
                    scheduledRescan('DOM mutation');
                    return;
                }
            }
        });

        mutationObserver.observe(target, {
            childList:     true,
            subtree:       true,
            characterData: true
        });

        console.log('[GPA Scanner] Live DOM watcher active on:', target.tagName || 'BODY');
    }

    // ── Periodic safety-net rescan ───────────────────────────────────────────
    function startPeriodicRescan() {
        if (periodicTimer) clearInterval(periodicTimer);
        periodicTimer = setInterval(function () {
            scheduledRescan('periodic (' + PERIODIC_MS / 1000 + 's)');
        }, PERIODIC_MS);
    }

    // ── Message listener (manual trigger from popup) ─────────────────────────
    chrome.runtime.onMessage.addListener(function (request, sender, sendResponse) {
        if (request && request.action === 'scanGpaSnapshot') {
            captureAndStoreSnapshot()
                .then(function (result) { sendResponse(result); })
                .catch(function (err) {
                    sendResponse({ ok: false, reason: err && err.message ? err.message : 'Unknown scan error' });
                });
            return true; // keep channel open for async response
        }
    });

    // ── Bootstrap ────────────────────────────────────────────────────────────
    console.log('[GPA Scanner] Initialising live scanner…');
    
    // Retry mechanism: Try to scan multiple times in case table isn't ready yet
    async function bootstrapWithRetry() {
        var maxRetries = 5;
        var retryDelay = 2000; // 2 seconds between retries
        
        for (var attempt = 1; attempt <= maxRetries; attempt++) {
            try {
                console.log('[GPA Scanner] Scan attempt ' + attempt + '/' + maxRetries);
                await captureAndStoreSnapshot();
                console.log('[GPA Scanner] ✓ Scan successful on attempt ' + attempt);
                break; // Success, exit retry loop
            } catch (e) {
                console.warn('[GPA Scanner] Scan attempt ' + attempt + ' failed:', e);
                if (attempt < maxRetries) {
                    console.log('[GPA Scanner] Retrying in ' + retryDelay + 'ms...');
                    await new Promise(function(resolve) { setTimeout(resolve, retryDelay); });
                } else {
                    console.error('[GPA Scanner] All ' + maxRetries + ' scan attempts failed. Proceeding with watchers only.');
                }
            }
        }
        
        // Start live watchers regardless of success
        startLiveWatcher();
        startPeriodicRescan();
    }
    
    bootstrapWithRetry();

})();
