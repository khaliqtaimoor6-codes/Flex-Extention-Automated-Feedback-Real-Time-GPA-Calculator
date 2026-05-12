/**
 * ui/predictor.js
 * 
 * Purpose: Handles the creation of the Predictor Table structure and safe event delegation.
 * Architecture: ES6 Module. UI Rendering only. Emits events back to controllers.
 */

const AVAILABLE_GRADES = ['D', 'D+', 'C-', 'C', 'C+', 'B-', 'B', 'B+', 'A-', 'A', 'A+'];

/**
 * Builds the HTML string for the predictor table based on course data.
 * @param {Array} courses - Array of course objects for the current/predicted semester
 * @returns {string} Safe HTML string for the table
 */
export function buildPredictorTableHTML(courses) {
    if (!courses || courses.length === 0) {
        return `<div style="padding: 16px; color: #a1a1aa;">No current semester courses detected for prediction.</div>`;
    }

    let rowsHtml = '';

    for (let i = 0; i < courses.length; i++) {
        const course = courses[i];
        
        let optionsHtml = '';
        const currentGrade = (course.grade && course.grade !== 'N/A' && course.grade !== '') ? course.grade : 'A'; // default to A for predictions if unset
        
        // Build option list safely
        for (let j = 0; j < AVAILABLE_GRADES.length; j++) {
            const grade = AVAILABLE_GRADES[j];
            const isSelected = grade === currentGrade ? 'selected' : '';
            optionsHtml += `<option value="${grade}" ${isSelected}>${grade}</option>`;
        }

        // Defensive escaping to prevent injection if course titles have weird characters
        const safeCode = (course.code || '').replace(/</g, "&lt;");
        const safeTitle = (course.title || '').replace(/</g, "&lt;");
        const credits = course.credits || 0;
        
        // We use data-attributes (data-course-idx) so we can map dropdown changes back to the array cleanly
        rowsHtml += `
            <tr class="ff-predictor-row">
                <td style="font-weight: 500;">${safeCode}</td>
                <td>${safeTitle}</td>
                <td>${credits}</td>
                <td>
                    <select class="ff-select ff-grade-dropdown" data-course-idx="${i}">
                        ${optionsHtml}
                    </select>
                </td>
            </tr>
        `;
    }

    return `
        <div class="ff-table-wrapper">
            <table class="ff-table">
                <thead>
                    <tr>
                        <th>Course Code</th>
                        <th>Title</th>
                        <th>Cr. Hrs</th>
                        <th>Estimated Grade</th>
                    </tr>
                </thead>
                <tbody id="ff-predictor-tbody">
                    ${rowsHtml}
                </tbody>
            </table>
        </div>
    `;
}

/**
 * Attaches a single delegated event listener securely to the table.
 * Uses a dataset flag to prevent duplicating listeners if render applies twice.
 * 
 * @param {Element} container - The DOM wrapper containing the table
 * @param {Function} onChangeCallback - Callback invoked when a grade is altered: function(index, newGrade)
 */
export function attachPredictorDelegation(container, onChangeCallback) {
    if (!container) return;

    // Prevent duplicate event binding!
    if (container.dataset.ffListenerAttached === 'true') {
        console.debug("[GPA UI] Predictor listeners already attached to this container. Skipping duplicate.");
        return;
    }

    container.addEventListener('change', function(event) {
        // Safe delegated capturing: Only trigger if the target is our dropdown
        if (event.target && event.target.classList.contains('ff-grade-dropdown')) {
            const courseIdx = parseInt(event.target.getAttribute('data-course-idx'), 10);
            const newGrade = event.target.value;
            
            console.debug(`[GPA UI] Predictor input changed: Course Index [${courseIdx}] -> New Grade [${newGrade}]`);
            
            // Pass data back up to the controller without calculating here!
            if (typeof onChangeCallback === 'function' && !isNaN(courseIdx)) {
                onChangeCallback(courseIdx, newGrade);
            }
        }
    });

    container.dataset.ffListenerAttached = 'true';
    console.debug("[GPA UI] Predictor delegation listeners successfully attached.");
}
