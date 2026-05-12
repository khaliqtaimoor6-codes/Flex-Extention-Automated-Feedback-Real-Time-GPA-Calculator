/**
 * utils/repeatHandler.js
 * 
 * Purpose: Identifies repeated courses and standardizes the logic where new grades replace old grades.
 * Architecture: ES6 Module. Pure functions only. Does NOT interact with the DOM or UI.
 */

// Helper to determine if input is a valid array of course objects
function isValidCourseList(courses) {
    return Array.isArray(courses) && courses.length > 0;
}

/**
 * Normalizes course codes for strict comparison.
 * Extracts "CS101" from strings like "CS-101 (Lab)" if necessary.
 * 
 * @param {string} code - The raw course code
 * @returns {string} Normalized alphanumeric code
 */
function normalizeCourseCode(code) {
    if (!code || typeof code !== 'string') return '';
    return code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/**
 * Analyzes a chronologically ordered array of all courses to identify repeats.
 * Adds metadata to course objects regarding their repeat status.
 * 
 * @param {Array} allCoursesChronological - Flat array of all courses chronologically sorted (earliest to latest attempt).
 * @returns {Array} The annotated array of courses.
 */
export function detectRepeatedCourses(allCoursesChronological) {
    if (!isValidCourseList(allCoursesChronological)) return [];

    const courseMap = new Map();
    const result = [];

    // Chronological iterations allow us to track course history
    for (let i = 0; i < allCoursesChronological.length; i++) {
        // Create a shallow copy so we don't uncontrollably mutate the original reference
        const currentAttempt = { ...allCoursesChronological[i] };
        
        // Defensive check for missing course codes
        if (!currentAttempt.code) {
            result.push(currentAttempt);
            continue; 
        }

        const normalizedCode = normalizeCourseCode(currentAttempt.code);
        
        if (courseMap.has(normalizedCode)) {
            // This is a repeat!
            const previousAttempts = courseMap.get(normalizedCode);
            const immediatelyPrevious = previousAttempts[previousAttempts.length - 1];

            // Annotate current attempt
            currentAttempt.isRepeat = true;
            currentAttempt.attemptNumber = previousAttempts.length + 1;
            currentAttempt.previousGrade = immediatelyPrevious.grade;
            
            // Generate semantic warnings & badges
            currentAttempt.repeatBadge = `Repeat (Attempt ${currentAttempt.attemptNumber})`;
            currentAttempt.repeatWarning = `Replaces prior grade of: ${immediatelyPrevious.grade}`;

            // Annotate previous attempts so UI knows they are superseded
            previousAttempts.forEach(attempt => {
                attempt.isSuperseded = true;
                attempt.supersededByGrade = currentAttempt.grade;
            });
            
            previousAttempts.push(currentAttempt);
        } else {
            // First time taking the course
            currentAttempt.isRepeat = false;
            currentAttempt.attemptNumber = 1;
            currentAttempt.isSuperseded = false;
            
            courseMap.set(normalizedCode, [currentAttempt]);
        }

        result.push(currentAttempt);
    }

    return result;
}

/**
 * Returns strictly the latest attempt for a given course code.
 * 
 * @param {string} courseCode - The course code to search for
 * @param {Array} allCoursesChronological - Flat array of all courses taken
 * @returns {Object|null} The latest course object attempt, or null if not found
 */
export function getLatestCourseAttempt(courseCode, allCoursesChronological) {
    if (!courseCode || typeof courseCode !== 'string') return null;
    if (!isValidCourseList(allCoursesChronological)) return null;

    const targetCode = normalizeCourseCode(courseCode);
    let latestAttempt = null;

    for (let i = 0; i < allCoursesChronological.length; i++) {
        const course = allCoursesChronological[i];
        if (course.code && normalizeCourseCode(course.code) === targetCode) {
            // Since array is chronologically sorted, latest iteration is always newest
            latestAttempt = course;
        }
    }

    return latestAttempt;
}

/**
 * Filters the master course list specifically for CGPA calculations.
 * Removes older superseded attempts to prevent double credit counting and old graded contamination.
 * 
 * @param {Array} allCoursesChronological - Flat array of all courses taken (chronologically)
 * @returns {Array} A filtered list containing only the valid courses that should affect CGPA.
 */
export function filterCoursesForCGPA(allCoursesChronological) {
    if (!isValidCourseList(allCoursesChronological)) return [];

    // First detect repeats to inject metadata
    const annotatedCourses = detectRepeatedCourses(allCoursesChronological);
    
    // Using simple loop logic for defensive safety and control
    const validForCGPA = [];
    
    for (let i = 0; i < annotatedCourses.length; i++) {
        const course = annotatedCourses[i];
        
        // If a course has been superseded by a newer attempt, drop it from CGPA math!
        if (course.isSuperseded) {
            console.debug(`[Repeat Handler] Dropping ${course.code} (${course.grade}) from CGPA as it was repeated.`);
            continue;
        }

        validForCGPA.push(course);
    }

    return validForCGPA;
}

/*
========================================================================
SAMPLE TEST DATA EXAMPLES
========================================================================

// Assuming a chronologically sorted chronological master array:
const chronologicalTranscript = [
    // Fall 2022
    { code: "CS101", name: "Intro to Computing", credits: 4, grade: "D" },
    { code: "MATH101", name: "Calculus", credits: 3, grade: "F" },
    
    // Spring 2023 - Student repeats Calculus to clear the F
    { code: "MATH101", name: "Calculus", credits: 3, grade: "B-" },
    
    // Fall 2023 - Student repeats CS101 to improve the D
    { code: "CS101", name: "Intro to Computing", credits: 4, grade: "A" }
];

// Usage 1: detectRepeatedCourses()
// It identifies that CS101 in Fall 2023 is a repeat, tagging it with `isRepeat: true`
// It tags the original Fall 2022 CS101 with `isSuperseded: true`

// Usage 2: filterCoursesForCGPA()
const cgpaReadyData = filterCoursesForCGPA(chronologicalTranscript);
// cgpaReadyData only contains 2 objects: 
// 1. { code: "MATH101", grade: "B-" } (The improved retry)
// 2. { code: "CS101", grade: "A" } (The improved retry)
//
// The older "F" and "D" grades are safely discarded so gpaCalculator.js NEVER sees them.
// The credits also do not double count, maintaining perfect CGPA balance!
*/