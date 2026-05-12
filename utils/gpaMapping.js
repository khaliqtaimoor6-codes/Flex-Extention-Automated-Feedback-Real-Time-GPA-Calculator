/**
 * utils/gpaMapping.js
 * 
 * Purpose: Stores constants and maps for letter grades to GPA points.
 * Architecture: ES6 Module. Exports values so they strictly remain within module scope
 * automatically preventing global namespace pollution.
 */

// 1. Single immutable grade mapping object for FAST grading schema
export const GRADE_POINTS = Object.freeze({
    'A+': 4.00,
    'A':  4.00,
    'A-': 3.67,
    'B+': 3.33,
    'B':  3.00,
    'B-': 2.67,
    'C+': 2.33,
    'C':  2.00,
    'C-': 1.67,
    'D+': 1.33,
    'D':  1.00,
    'F':  0.00
});

/**
 * Safely looks up the points for a given letter grade.
 * Includes error handling for boundary cases.
 * 
 * @param {string} gradeLetter - The grade (e.g., 'A', 'B+')
 * @returns {number|null} The corresponding grade points, or null if invalid
 */
export function getGradePoint(gradeLetter) {
    // Error handling: ensure input is a valid string
    if (!gradeLetter || typeof gradeLetter !== 'string') {
        console.error(`[GPA Mapping] Error: Invalid grade input type (expected string, got ${typeof gradeLetter})`);
        return null;
    }

    const normalizedGrade = gradeLetter.trim().toUpperCase();
    
    // Check if the grade actually exists in our FAST schema
    if (!GRADE_POINTS.hasOwnProperty(normalizedGrade)) {
        console.warn(`[GPA Mapping] Warning: Unrecognized grade letter "${normalizedGrade}"`);
        return null;
    }

    const points = GRADE_POINTS[normalizedGrade];
    console.debug(`[GPA Mapping] Found ${points.toFixed(2)} points for grade "${normalizedGrade}"`);
    
    return points;
}

/**
 * Determines if a grade is considered a broadly passing grade (Not an F).
 * Note: D+ and D are historically passing (even if they require probation).
 * 
 * @param {string} gradeLetter - The grade (e.g., 'A', 'F')
 * @returns {boolean} True if passing, false otherwise.
 */
export function isPassingGrade(gradeLetter) {
    const points = getGradePoint(gradeLetter);
    
    if (points === null) {
        console.error(`[GPA Mapping] Error: Cannot determine passing status for invalid grade: ${gradeLetter}`);
        return false;
    }

    // Anything strictly greater than an F (0.00) is technically passing a course
    const isPassing = points > 0.00;
    console.debug(`[GPA Mapping] Grade "${gradeLetter}" passing status evaluated to: ${isPassing}`);
    
    return isPassing;
}
