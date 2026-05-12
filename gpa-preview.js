/**
 * gpa-preview.js
 *
 * Real-time CGPA calculator for the FAST Flex GPA Preview page.
 *
 * Flow:
 *  1. Load the live snapshot stored by gpaScanner.js (from chrome.storage.local).
 *  2. Identify historical semesters (all except the current one) to establish baseline CGPA.
 *  3. Display current-semester courses with grade dropdowns.
 *  4. Recalculate projected CGPA on every grade change.
 *  5. Render semester GPA bars + SGPA trend chart.
 */

import { renderAnalyticsChart, destroyAllCharts } from './ui/chartManager.js';
import { calculateCGPA, calculateSemesterGPA, calculateTotalCredits } from './utils/gpaCalculator.js';
import { filterCoursesForCGPA }  from './utils/repeatHandler.js';
import { getGradePoint, GRADE_POINTS, isPassingGrade } from './utils/gpaMapping.js';
import { initializeStorage, getEstimatedGrades, saveEstimatedGrades } from './utils/storageManager.js';

// ── Constants ────────────────────────────────────────────────────────────────
const SNAPSHOT_KEY   = 'ff_gpa_live_snapshot';
const GRADE_OPTIONS  = ['A+','A','A-','B+','B','B-','C+','C','C-','D+','D','F'];

// All possible grades in pick-order (N/A = placeholder, user must choose)
const SELECT_GRADES = ['N/A', ...GRADE_OPTIONS];

// ── Semester selection ────────────────────────────────────────────────────────
// IMPORTANT: We NEVER use name-based comparison to find the latest semester.
// The FAST FLEX transcript renders semesters oldest-to-newest, top-to-bottom.
// The snapshot.currentSemester is already set by gpaScanner.js based on DOM order.
// We simply use that directly — no name comparison logic needed.

// ── App state ─────────────────────────────────────────────────────────────────
const state = {
    snapshot:           null,   // raw snapshot from storage
    historicalSemesters: [],    // semesters BEFORE the current one
    currentSemester:    null,   // { name, courses[] }
    estimatedGrades:    {},     // { courseCode: gradeString }
    officialCgpa:       0,      // CGPA as reported on transcript
    totalHistoricalCredits: 0,
};

// ── DOM refs ──────────────────────────────────────────────────────────────────
const dom = {
    pageSubtitle:      () => document.getElementById('pageSubtitle'),
    semesterPill:      () => document.getElementById('semesterPill'),
    creditsPill:       () => document.getElementById('creditsPill'),
    statCurrentCgpa:   () => document.getElementById('statCurrentCgpa'),
    statCurrentCredits:() => document.getElementById('statCurrentCredits'),
    statProjectedCgpa: () => document.getElementById('statProjectedCgpa'),
    statDeltaHint:     () => document.getElementById('statDeltaHint'),
    statSemGpa:        () => document.getElementById('statSemGpa'),
    statSemCourses:    () => document.getElementById('statSemCourses'),
    statSemCredits:    () => document.getElementById('statSemCredits'),
    currentSemLabel:   () => document.getElementById('currentSemLabel'),
    courseTableWrap:   () => document.getElementById('courseTableWrap'),
    projBig:           () => document.getElementById('projBig'),
    projDelta:         () => document.getElementById('projDelta'),
    semBarsWrap:       () => document.getElementById('semBarsWrap'),
    footerDot:         () => document.getElementById('footerDot'),
    footerMsg:         () => document.getElementById('footerMsg'),
};

function setFooter(msg, type = 'ok') {
    const d = dom.footerDot();
    const m = dom.footerMsg();
    if (d) { d.className = `dot ${type === 'ok' ? '' : type === 'warn' ? 'warn' : 'err'}`; }
    if (m) m.textContent = msg;
}

// ── Grade helpers ─────────────────────────────────────────────────────────────
function gradeForCourse(course) {
    // Use estimated grade if set; fall back to transcript grade if real; else N/A
    return state.estimatedGrades[course.code]
        || (course.grade !== 'N/A' ? course.grade : 'N/A');
}

// ── Build current-semester course list with estimated grades applied ───────────
function buildCurrentCourses() {
    if (!state.currentSemester) {
        console.log("[GPA Preview] No current semester set");
        return [];
    }
    
    // Handle both .courses and potential alternative property names
    const coursesList = state.currentSemester.courses 
        || state.currentSemester.subjects 
        || state.currentSemester.rows 
        || state.currentSemester.entries
        || state.currentSemester.records
        || [];
    
    console.log("[GPA Preview] Current semester courses list:", coursesList);
    
    if (!Array.isArray(coursesList)) {
        console.warn("[GPA Preview] Courses list is not an array:", coursesList);
        return [];
    }
    
    return coursesList.map(c => ({
        ...c,
        grade: gradeForCourse(c)
    }));
}

// ── Collect ALL historical flat courses (excluding current semester) ───────────
function buildHistoricalFlat() {
    return state.historicalSemesters.flatMap(s => 
        s.courses || s.subjects || s.rows || s.entries || s.records || []
    );
}

// ── CGPA calculation ──────────────────────────────────────────────────────────
function calcProjectedCgpa() {
    const historicalFlat = buildHistoricalFlat();
    const currentCourses = buildCurrentCourses().filter(c => c.grade !== 'N/A');
    const combined       = filterCoursesForCGPA([...historicalFlat, ...currentCourses]);
    return calculateCGPA([combined]);
}

function calcCurrentSemesterGpa() {
    const courses = buildCurrentCourses().filter(c => c.grade !== 'N/A');
    return calculateSemesterGPA(courses);
}

// ── Render stat cards ──────────────────────────────────────────────────────────
function renderStats() {
    const projCgpa = calcProjectedCgpa();
    const semGpa   = calcCurrentSemesterGpa();
    
    // Safely access courses
    const currentCourses = state.currentSemester?.courses 
        || state.currentSemester?.subjects 
        || state.currentSemester?.rows 
        || [];
    
    const semCredits = currentCourses.reduce((s, c) => s + (c.credits || 0), 0);
    const officialCgpa = state.officialCgpa;

    const delta = projCgpa - officialCgpa;

    // Top-left: official CGPA
    const elCurr = dom.statCurrentCgpa();
    if (elCurr) elCurr.textContent = officialCgpa > 0 ? officialCgpa.toFixed(2) : '—';
    const elCurrSub = dom.statCurrentCredits();
    if (elCurrSub) elCurrSub.textContent = `${state.totalHistoricalCredits} credits completed`;

    // Projected
    const elProj = dom.statProjectedCgpa();
    if (elProj) elProj.textContent = projCgpa > 0 ? projCgpa.toFixed(2) : '—';

    const elDeltaHint = dom.statDeltaHint();
    if (elDeltaHint) {
        if (projCgpa > 0 && officialCgpa > 0) {
            const sign = delta >= 0 ? '+' : '';
            elDeltaHint.textContent = `${sign}${delta.toFixed(2)} from current`;
            elDeltaHint.style.color = delta > 0 ? '#6ee7b7' : delta < 0 ? '#fca5a5' : '';
        } else {
            elDeltaHint.textContent = 'After current semester';
            elDeltaHint.style.color = '';
        }
    }

    // Sem GPA
    const elSemGpa = dom.statSemGpa();
    if (elSemGpa) elSemGpa.textContent = semGpa > 0 ? semGpa.toFixed(2) : '—';

    const elSemCourses = dom.statSemCourses();
    const graded = buildCurrentCourses().filter(c => c.grade !== 'N/A').length;
    const total  = (state.currentSemester?.courses || []).length;
    if (elSemCourses) elSemCourses.textContent = `${graded}/${total} courses graded`;

    // Sem credits
    const elSemCred = dom.statSemCredits();
    if (elSemCred) elSemCred.textContent = semCredits > 0 ? String(semCredits) : '—';

    // Pills
    const semPill = dom.semesterPill();
    if (semPill) semPill.textContent = state.currentSemester?.name || '— Semester';
    const credPill = dom.creditsPill();
    if (credPill) credPill.textContent = `${state.totalHistoricalCredits + semCredits} Total Credits`;

    // Big projected number
    const elBig = dom.projBig();
    if (elBig) elBig.textContent = projCgpa > 0 ? projCgpa.toFixed(2) : '—';

    const elDelta = dom.projDelta();
    if (elDelta) {
        if (projCgpa > 0 && officialCgpa > 0) {
            const sign = delta >= 0 ? '▲ +' : '▼ ';
            elDelta.textContent = `${sign}${delta.toFixed(2)} from current CGPA`;
            elDelta.className = `proj-delta ${delta > 0 ? 'up' : delta < 0 ? 'down' : 'same'}`;
        } else if (projCgpa > 0) {
            elDelta.textContent = `Estimated CGPA: ${projCgpa.toFixed(2)}`;
            elDelta.className = 'proj-delta same';
        } else {
            elDelta.textContent = 'Set grades to calculate';
            elDelta.className = 'proj-delta same';
        }
    }
}

// ── Render course table ────────────────────────────────────────────────────────
function renderCourseTable() {
    const wrap = dom.courseTableWrap();
    if (!wrap) return;

    // Safely get courses from currentSemester
    const currentCourses = state.currentSemester?.courses 
        || state.currentSemester?.subjects 
        || state.currentSemester?.rows 
        || [];

    if (!state.currentSemester || !Array.isArray(currentCourses) || currentCourses.length === 0) {
        console.log("[GPA Preview] No courses found. CurrentSemester:", state.currentSemester);
        wrap.innerHTML = `
            <div class="empty-state">
                <div class="empty-icon">📋</div>
                <div class="empty-title">No courses found for current semester</div>
                <div class="empty-hint">Navigate to your transcript page on the FAST portal, then click <strong>Open GPA Preview</strong> in the extension popup.</div>
            </div>`;
        return;
    }

    const courses = currentCourses;
    const semLabel = dom.currentSemLabel();
    if (semLabel) semLabel.textContent = `— ${state.currentSemester.name}`;

    const rows = courses.map((course, idx) => {
        const assignedGrade = gradeForCourse(course);
        const isInProgress  = course.grade === 'N/A';
        const gp            = getGradePoint(assignedGrade);
        const passFail      = gp !== null ? (isPassingGrade(assignedGrade) ? 'Pass' : 'Fail') : '—';
        const pfColor       = gp !== null ? (isPassingGrade(assignedGrade) ? 'var(--accent-green)' : 'var(--accent-red)') : 'var(--text-muted)';
        const qualPts       = (gp !== null && course.credits) ? (gp * course.credits).toFixed(2) : '—';

        const options = SELECT_GRADES.map(g => {
            const selected = g === assignedGrade ? 'selected' : '';
            return `<option value="${g}" ${selected}>${g}</option>`;
        }).join('');

        const isRepeat = course.isRepeat ? `<span class="repeat-badge">↻ Repeat</span>` : '';

        return `
        <tr data-idx="${idx}">
            <td><div class="course-code">${course.code}</div>${isRepeat}</td>
            <td><div class="course-title">${course.title}</div></td>
            <td class="course-credits">${course.credits}</td>
            <td>
                <select class="grade-select" data-code="${course.code}" data-grade="${assignedGrade}" aria-label="Grade for ${course.code}">
                    ${options}
                </select>
            </td>
            <td class="course-credits">${qualPts}</td>
            <td><span class="course-status" style="color:${pfColor}">${passFail}</span></td>
        </tr>`;
    }).join('');

    wrap.innerHTML = `
        <table class="course-table">
            <thead>
                <tr>
                    <th>Code</th>
                    <th>Course Title</th>
                    <th style="text-align:center">Cr. Hrs</th>
                    <th>Est. Grade</th>
                    <th style="text-align:center">Qual. Pts</th>
                    <th>Pass/Fail</th>
                </tr>
            </thead>
            <tbody>${rows}</tbody>
        </table>`;

    // Attach change listeners via delegation
    wrap.querySelectorAll('.grade-select').forEach(sel => {
        sel.addEventListener('change', (e) => {
            const code  = e.target.dataset.code;
            const grade = e.target.value;

            // Update grade attribute for CSS colour coding
            e.target.setAttribute('data-grade', grade);

            // Save to state
            if (grade === 'N/A') {
                delete state.estimatedGrades[code];
            } else {
                state.estimatedGrades[code] = grade;
            }

            // Persist
            saveEstimatedGrades({ ...state.estimatedGrades }).catch(() => {});

            // Re-render stats (cheap) and refresh the row's quality pts + pass/fail in-place
            renderStats();
            refreshTableRow(wrap, code);
        });
    });
}

/** Refreshes only the quality points and pass/fail cells of a single row without full re-render */
function refreshTableRow(wrap, courseCode) {
    const course = state.currentSemester?.courses.find(c => c.code === courseCode);
    if (!course) return;
    const assignedGrade = gradeForCourse(course);
    const gp = getGradePoint(assignedGrade);
    const passFail = gp !== null ? (isPassingGrade(assignedGrade) ? 'Pass' : 'Fail') : '—';
    const pfColor  = gp !== null ? (isPassingGrade(assignedGrade) ? 'var(--accent-green)' : 'var(--accent-red)') : 'var(--text-muted)';
    const qualPts  = (gp !== null && course.credits) ? (gp * course.credits).toFixed(2) : '—';

    const row = wrap.querySelector(`select[data-code="${courseCode}"]`)?.closest('tr');
    if (!row) return;
    const tds = row.querySelectorAll('td');
    if (tds[4]) tds[4].textContent = qualPts;
    if (tds[5]) {
        tds[5].innerHTML = `<span class="course-status" style="color:${pfColor}">${passFail}</span>`;
    }
}

// ── Render semester GPA bar history ───────────────────────────────────────────
function renderSemesterBars() {
    const wrap = dom.semBarsWrap();
    if (!wrap) return;

    const allSemesters = [...state.historicalSemesters];
    // Add current semester as projected row
    if (state.currentSemester) {
        const semGpa = calcCurrentSemesterGpa();
        allSemesters.push({
            name: `${state.currentSemester.name} (Est.)`,
            _sgpa: semGpa,
            _projected: true
        });
    }

    if (allSemesters.length === 0) {
        wrap.innerHTML = `<div class="empty-state" style="padding:20px 0;"><div class="empty-hint">No historical data yet.</div></div>`;
        return;
    }

    // Compute SGPAs for historical semesters
    const rows = allSemesters.map(sem => {
        const sgpa = sem._sgpa !== undefined
            ? sem._sgpa
            : calculateSemesterGPA(sem.courses || []);
        const pct  = Math.min(100, (sgpa / 4.0) * 100);
        const isProj = !!sem._projected;
        return `
        <div class="sem-gpa-bar-row">
            <div class="sem-gpa-bar-label" title="${sem.name}">${(sem.name || '').substring(0, 9)}</div>
            <div class="sem-gpa-bar-track">
                <div class="sem-gpa-bar-fill" style="width:${pct}%;${isProj ? 'opacity:0.55;background:linear-gradient(90deg,var(--accent-violet),var(--accent-blue))' : ''}"></div>
            </div>
            <div class="sem-gpa-bar-val" style="${isProj ? 'color:var(--accent-violet)' : ''}">${sgpa > 0 ? sgpa.toFixed(2) : '—'}</div>
        </div>`;
    }).join('');

    wrap.innerHTML = rows;
}

// ── Render SGPA trend chart ────────────────────────────────────────────────────
// yearOf: extracts the 4-digit year from a semester name string, used only for
// building chart axis labels (e.g. "Fall 2024" → 2024). Not used for semester selection.
function yearOf(name) {
    const m = (name || '').match(/20\d{2}/);
    return m ? parseInt(m[0], 10) : 0;
}
function renderCharts() {
    destroyAllCharts();

    const historicalSgpas = state.historicalSemesters.map(s => calculateSemesterGPA(s.courses || []));
    const historicalLabels = state.historicalSemesters.map(s => (s.name || '').replace(/\s\d{4}/, '').trim() + ' ' + (yearOf(s.name) || ''));
    const projSgpa = calcCurrentSemesterGpa();
    const projLabel = state.currentSemester
        ? `${state.currentSemester.name} ★`
        : 'Current';

    if (historicalSgpas.length === 0 && projSgpa === 0) return;

    renderAnalyticsChart('chart-sgpa', {
        labels:   [...historicalLabels, projLabel],
        datasets: [
            {
                name: 'SGPA',
                data: [...historicalSgpas, null],
                type: 'historical'
            },
            {
                name: 'Projected SGPA',
                data: [...Array(historicalSgpas.length).fill(null), projSgpa],
                type: 'projected'
            }
        ]
    });
}

// ── Render all-semesters collective summary ────────────────────────────────────
function renderAllSemestersSummary() {
    const panel = document.getElementById('allSemestersSummaryPanel');
    const wrap  = document.getElementById('allSemestersWrap');
    if (!panel || !wrap) return;

    const allSems = [...state.historicalSemesters];
    if (state.currentSemester) allSems.push(state.currentSemester);

    if (allSems.length === 0) {
        panel.style.display = 'none';
        return;
    }

    panel.style.display = '';

    // Build table rows: one per semester, showing its courses + SGPA
    const semRows = allSems.map((sem, idx) => {
        const isLatest   = sem.name === state.currentSemester?.name;
        const sgpa       = isLatest ? calcCurrentSemesterGpa() : calculateSemesterGPA(sem.courses || []);
        const courses    = sem.courses || [];
        const semCredits = courses.reduce((s, c) => s + (c.credits || 0), 0);
        const label      = isLatest ? `${sem.name} ★ (Current)` : sem.name;

        const courseRows = courses.map(c => {
            const gradeDisplay = isLatest ? (gradeForCourse(c) || 'N/A') : c.grade;
            const gradeColor   = gradeDisplay === 'N/A' ? 'var(--text-muted)'
                : gradeDisplay.startsWith('A') ? 'var(--accent-green)'
                : gradeDisplay.startsWith('B') ? '#93c5fd'
                : gradeDisplay.startsWith('C') ? 'var(--accent-amber)'
                : 'var(--accent-red)';
            return `<tr style="font-size:0.8rem;">
                <td style="padding:3px 8px;color:var(--text-muted);">${c.code}</td>
                <td style="padding:3px 8px;">${c.title}</td>
                <td style="padding:3px 8px;text-align:center;">${c.credits}</td>
                <td style="padding:3px 8px;text-align:center;color:${gradeColor};font-weight:600;">${gradeDisplay}</td>
            </tr>`;
        }).join('');

        const sgpaColor = sgpa >= 3.5 ? 'var(--accent-green)' : sgpa >= 2.5 ? '#93c5fd' : 'var(--accent-amber)';

        return `
        <div style="margin-bottom:16px;border:1px solid var(--border);border-radius:var(--radius-md);overflow:hidden;">
            <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 12px;background:rgba(255,255,255,0.04);border-bottom:1px solid var(--border);">
                <span style="font-weight:600;font-size:0.88rem;color:${isLatest ? 'var(--accent-green)' : 'var(--text)'};">${label}</span>
                <span style="display:flex;gap:12px;font-size:0.78rem;color:var(--text-muted);">
                    <span>${semCredits} cr.</span>
                    <span style="color:${sgpaColor};font-weight:700;">SGPA ${sgpa > 0 ? sgpa.toFixed(2) : '—'}</span>
                </span>
            </div>
            <table style="width:100%;border-collapse:collapse;">
                <thead><tr style="font-size:0.72rem;color:var(--text-faint);text-transform:uppercase;letter-spacing:0.08em;">
                    <th style="padding:4px 8px;text-align:left;">Code</th>
                    <th style="padding:4px 8px;text-align:left;">Course</th>
                    <th style="padding:4px 8px;text-align:center;">Cr.</th>
                    <th style="padding:4px 8px;text-align:center;">Grade</th>
                </tr></thead>
                <tbody>${courseRows}</tbody>
            </table>
        </div>`;
    }).join('');

    wrap.innerHTML = semRows;

    // Wire toggle if not already wired
    const toggle  = document.getElementById('allSemestersToggle');
    const chevron = document.getElementById('allSemestersChevron');
    if (toggle && !toggle._wired) {
        toggle._wired = true;
        toggle.addEventListener('click', () => {
            const isOpen = wrap.style.display !== 'none';
            wrap.style.display = isOpen ? 'none' : '';
            if (chevron) chevron.textContent = isOpen ? '▼ Expand' : '▲ Collapse';
        });
    }
}

// ── Full render ────────────────────────────────────────────────────────────────
function renderAll() {
    renderStats();
    renderCourseTable();
    renderSemesterBars();
    renderCharts();
    renderAllSemestersSummary();
}

// ── Bootstrap ─────────────────────────────────────────────────────────────────
async function bootstrap() {
    console.log('[GPA Preview] Bootstrap starting...');
    try {
        // Try to initialize storage (in case we're in the extension context)
        if (typeof chrome !== 'undefined' && chrome.storage?.local) {
            console.log('[GPA Preview] chrome.storage.local available');
            await initializeStorage();

            const [savedGrades, stored] = await Promise.all([
                getEstimatedGrades(),
                chrome.storage.local.get([SNAPSHOT_KEY])
            ]);

            console.log('[GPA Preview] Stored data from chrome.storage.local:', stored);
            console.log('[GPA Preview] SNAPSHOT_KEY used:', SNAPSHOT_KEY);

            state.estimatedGrades = { ...savedGrades };

            const snapshot = stored?.[SNAPSHOT_KEY];
            
            console.log('[GPA Preview] Retrieved snapshot:', snapshot);
            
            // Check if snapshot is stale (older than 24 hours)
            if (snapshot?.capturedAt) {
                const captureTime = new Date(snapshot.capturedAt).getTime();
                const now = Date.now();
                const ageMs = now - captureTime;
                const hours = Math.floor(ageMs / (1000 * 60 * 60));
                console.log('[GPA Preview] Snapshot age:', hours + ' hours');
                
                if (hours > 24) {
                    console.warn('[GPA Preview] ⚠️ Snapshot is ' + hours + ' hours old - may be stale');
                }
            }

            if (snapshot?.transcript) {
                console.log('[GPA Preview] ✓ Valid snapshot found in storage');
                state.snapshot     = snapshot;
                const transcript   = snapshot.transcript;
                const allSemesters = transcript.semesters || [];
                
                console.log('[GPA Preview] All semesters from snapshot:', allSemesters);
                console.log('[GPA Preview] snapshot.currentSemester:', snapshot.currentSemester);

                // CRITICAL FIX: Use the currentSemester directly from snapshot.
                // It was already selected by gpaScanner.js based on DOM order (last = latest).
                // DO NOT use name-based comparison logic.
                const currentSem = snapshot.currentSemester || null;
                const historical = allSemesters.filter(
                    s => s.name !== currentSem?.name
                );

                state.currentSemester      = currentSem;
                state.historicalSemesters  = historical;
                state.officialCgpa         = transcript.cgpa || 0;
                state.totalHistoricalCredits = historical.flatMap(s => s.courses || [])
                    .reduce((sum, c) => sum + (c.credits || 0), 0);

                const inProgressCount = (currentSem?.courses || []).filter(c => c.grade === 'N/A').length;

                const subtitle = dom.pageSubtitle();
                if (subtitle) {
                    subtitle.textContent = `Loaded live data from FAST portal · ${allSemesters.length} semesters · Current: ${currentSem?.name || 'Unknown'}`;
                }

                setFooter(
                    `Live snapshot captured at ${new Date(snapshot.capturedAt).toLocaleString()} · ${inProgressCount} course(s) awaiting grade estimate`,
                    inProgressCount > 0 ? 'warn' : 'ok'
                );

            } else {
                // No snapshot — use fallback demo data
                console.log('[GPA Preview] ✗ NO SNAPSHOT IN STORAGE. This means:');
                console.log('[GPA Preview]   • gpaScanner.js has not run yet, OR');
                console.log('[GPA Preview]   • You have not visited the FAST FLEX transcript page yet, OR');
                console.log('[GPA Preview]   • Storage was cleared');
                loadFallback('No portal snapshot found. Showing demo data. Open the transcript page first.');
            }

        } else {
            console.log('[GPA Preview] chrome.storage.local is NOT available');
            loadFallback('Extension storage unavailable. Showing demo data.');
        }

    } catch (err) {
        console.warn('[GPA Preview] Bootstrap error:', err);
        loadFallback('Preview loaded in demo mode.');
    }

    renderAll();
}

// ── Fallback demo data ─────────────────────────────────────────────────────────
function loadFallback(msg) {
    console.warn('[GPA Preview] LOADING FALLBACK - THIS IS DEMO DATA, NOT REAL TRANSCRIPT DATA');
    console.warn('[GPA Preview] Fallback reason:', msg);
    
    // IMPORTANT: Show clear error state instead of silently loading fake data
    const subtitle = dom.pageSubtitle();
    if (subtitle) {
        subtitle.innerHTML = '🚨 ERROR: Cannot load transcript data';
    }
    
    setFooter('❌ ' + msg + ' — NO REAL DATA LOADED', 'error');
    
    // Show a clear error message in the course table
    const wrap = dom.courseTableWrap();
    if (wrap) {
        wrap.innerHTML = `
            <div class="empty-state" style="color: red; padding: 30px; text-align: center; background: #ffe0e0; border: 2px solid red; border-radius: 8px;">
                <div class="empty-icon" style="font-size: 48px; margin-bottom: 10px;">❌</div>
                <div class="empty-title" style="color: darkred; font-size: 18px; font-weight: bold;">NO TRANSCRIPT DATA FOUND</div>
                <div class="empty-hint" style="color: darkred; margin-top: 15px; font-size: 14px;">
                    <strong>This is NOT real data.</strong><br><br>
                    To load your real transcript:<br>
                    1. Open the FAST FLEX portal<br>
                    2. Navigate to your transcript page<br>
                    3. Wait for the page to load completely<br>
                    4. Then open this preview page again<br><br>
                    <em>Reason: ${msg}</em>
                </div>
            </div>`;
    }
}
// ── Live update listener ───────────────────────────────────────────────────────
// Listens for "gpaSnapshotUpdated" broadcast from background.js (triggered by
// gpaScanner.js whenever it detects a grade/CGPA change on the portal page).
// When fired, we silently reload the snapshot and re-render — zero manual steps.
(function attachLiveUpdateListener() {
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.onMessage) return;

    chrome.runtime.onMessage.addListener(function (message) {
        if (!message || message.action !== 'gpaSnapshotUpdated') return;

        console.log('[GPA Preview] Live update received — refreshing data…', message.capturedAt);

        // Pull the freshest snapshot from storage and re-render
        chrome.storage.local.get([SNAPSHOT_KEY]).then(function (stored) {
            const snapshot = stored && stored[SNAPSHOT_KEY];
            if (!snapshot || !snapshot.transcript) return;

            const transcript   = snapshot.transcript;
            const allSemesters = transcript.semesters || [];

            // CRITICAL FIX: Use the currentSemester directly from snapshot.
            // It was already selected by gpaScanner.js based on DOM order (last = latest).
            // DO NOT use name-based comparison logic.
            const currentSem = snapshot.currentSemester || null;
            const historical = allSemesters.filter(
                s => s.name !== currentSem?.name
            );

            // Preserve user-entered estimated grades
            state.snapshot               = snapshot;
            state.currentSemester        = currentSem;
            state.historicalSemesters    = historical;
            state.officialCgpa           = transcript.cgpa || 0;
            state.totalHistoricalCredits = historical
                .flatMap(s => s.courses || [])
                .reduce((sum, c) => sum + (c.credits || 0), 0);

            const inProgressCount = (currentSem?.courses || []).filter(c => c.grade === 'N/A').length;

            const subtitle = dom.pageSubtitle();
            if (subtitle) {
                subtitle.textContent =
                    `Live data refreshed · ${allSemesters.length} semesters · Current: ${currentSem?.name || 'Unknown'}`;
            }

            setFooter(
                `Auto-refreshed at ${new Date(snapshot.capturedAt).toLocaleTimeString()} · CGPA: ${transcript.cgpa?.toFixed ? transcript.cgpa.toFixed(2) : transcript.cgpa} · ${inProgressCount} course(s) in progress`,
                inProgressCount > 0 ? 'warn' : 'ok'
            );

            renderAll();
        }).catch(function (err) {
            console.warn('[GPA Preview] Failed to reload snapshot on live update:', err);
        });
    });

    console.log('[GPA Preview] Live update listener attached — will auto-refresh when portal data changes.');
})();

// ── Entry point ────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', bootstrap);
