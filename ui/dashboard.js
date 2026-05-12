/**
 * ui/dashboard.js
 * 
 * Purpose: Manages the injection and rendering of the unified GPA dashboard cards.
 * Architecture: ES6 Module. Connects the statistical data blocks. Does NOT run layout calculations internally.
 */

/**
 * Generates the HTML layout for the top-level stats dashboard.
 * 
 * @param {Object} stats - The calculated summary statistics
 * @param {number} stats.currentCGPA - Live transcript CGPA
 * @param {number} stats.predictedCGPA - What it WILL be
 * @param {number} stats.semesterGPA - The predicted single semester GPA
 * @param {number} stats.totalCredits - Cumulative attempted/estimated credits
 * @returns {string} Fully structured safe HTML string
 */
export function buildDashboardStatsHTML(stats) {
    // Defaults with defensive checks fallback to 0.00
    const currentCGPA = (typeof stats.currentCGPA === 'number') ? stats.currentCGPA.toFixed(2) : '0.00';
    const predictedCGPA = (typeof stats.predictedCGPA === 'number') ? stats.predictedCGPA.toFixed(2) : '0.00';
    const sgpa = (typeof stats.semesterGPA === 'number') ? stats.semesterGPA.toFixed(2) : '0.00';
    const totalCredits = (typeof stats.totalCredits === 'number') ? stats.totalCredits : 0;

    return `
        <div class="ff-container" id="ff-main-dashboard">
            <div class="ff-header">
                <h2>FAST Grade Predictor</h2>
            </div>
            
            <div class="ff-stats-grid">
                <div class="ff-card">
                    <div class="ff-card-title">Current CGPA</div>
                    <div class="ff-card-value" id="ff-val-current-cgpa">${currentCGPA}</div>
                </div>

                <div class="ff-card ff-card-predict">
                    <div class="ff-card-title">Predicted CGPA</div>
                    <div class="ff-card-value" id="ff-val-predicted-cgpa">${predictedCGPA}</div>
                </div>

                <div class="ff-card">
                    <div class="ff-card-title">Predicted SGPA</div>
                    <div class="ff-card-value" id="ff-val-sgpa">${sgpa}</div>
                </div>

                <div class="ff-card">
                    <div class="ff-card-title">Total Credits</div>
                    <div class="ff-card-value" id="ff-val-credits">${totalCredits}</div>
                </div>
            </div>

            <!-- Predictor Table injects here -->
            <div id="ff-predictor-container"></div>
        </div>
    `;
}

/**
 * A fast DOM updater to change numbers without completely rerendering the HTML components natively.
 * Triggers smooth UI transitions if numbers change.
 * 
 * @param {Object} stats - The new calculated summary statistics
 */
export function updateDashboardStatsLive(stats) {
    if (!stats || typeof document === 'undefined') return;

    function safeUpdate(id, value) {
        const el = document.getElementById(id);
        if (el) {
            // Apply a brief pulse animation by toggling color styling temporarily (css handled)
            el.style.opacity = '0.5';
            setTimeout(() => {
                el.textContent = value;
                el.style.opacity = '1';
            }, 150);
        }
    }

    if (typeof stats.currentCGPA === 'number') safeUpdate('ff-val-current-cgpa', stats.currentCGPA.toFixed(2));
    if (typeof stats.predictedCGPA === 'number') safeUpdate('ff-val-predicted-cgpa', stats.predictedCGPA.toFixed(2));
    if (typeof stats.semesterGPA === 'number') safeUpdate('ff-val-sgpa', stats.semesterGPA.toFixed(2));
    if (typeof stats.totalCredits === 'number') safeUpdate('ff-val-credits', stats.totalCredits);
    
    console.debug("[GPA UI] Dashboard stats live update triggered.");
}
