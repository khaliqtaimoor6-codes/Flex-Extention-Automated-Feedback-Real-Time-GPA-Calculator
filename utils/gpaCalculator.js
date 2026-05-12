/**
 * utils/gpaCalculator.js
 * 
 * Purpose: Handles the mathematical calculation of SGPA and CGPA based on credits and grades.
 * Architecture: ES6 Module. Pure functions only. Does NOT interact with the DOM or UI.
 */

import { getGradePoint } from './gpaMapping.js';

/**
 * Validates course object to ensure it has valid credits and grades.
 * Isolated internally to prevent scope leakage.
 * 
 * @param {Object} course - The course object to validate
 * @returns {boolean} True if valid, false otherwise.
 */
function isValidCourse(course) {
    if (!course || typeof course !== 'object') return false;
    if (typeof course.credits !== 'number' || course.credits < 0) return false;
    if (typeof course.grade !== 'string' || course.grade.trim() === '') return false;
    return true;
}

/**
 * Calculates the total valid credit hours for a given array of courses.
 * 
 * @param {Array} courses - Array of course objects: { credits: Number, grade: String }
 * @returns {number} Sum of valid credit hours.
 */
export function calculateTotalCredits(courses) {
    if (!Array.isArray(courses) || courses.length === 0) {
        console.warn("[GPA Calculator] calculateTotalCredits: Input is empty or not an array.");
        return 0;
    }

    let totalCredits = 0;
    for (let i = 0; i < courses.length; i++) {
        const course = courses[i];
        if (isValidCourse(course) && getGradePoint(course.grade) !== null) {
            totalCredits += course.credits;
        } else {
            console.debug(`[GPA Calculator] calculateTotalCredits: Skipping invalid course record at index ${i}`);
        }
    }
    return totalCredits;
}

/**
 * Calculates Semester GPA (SGPA) based on course credits and grades.
 * 
 * @param {Array} semesterCourses - Array of course objects: { credits: Number, grade: String }
 * @returns {number} The calculated SGPA rounded to 2 decimal places. Returns 0.00 if unable to calculate.
 */
export function calculateSemesterGPA(semesterCourses) {
    if (!Array.isArray(semesterCourses) || semesterCourses.length === 0) {
        console.warn("[GPA Calculator] calculateSemesterGPA: Input is empty or not an array.");
        return 0.00;
    }

    let totalQualityPoints = 0;
    let totalCredits = 0;

    for (let i = 0; i < semesterCourses.length; i++) {
        const course = semesterCourses[i];
        if (isValidCourse(course)) {
            const gradePoint = getGradePoint(course.grade);
            if (gradePoint !== null) {
                totalQualityPoints += (course.credits * gradePoint);
                totalCredits += course.credits;
            } else {
                console.debug(`[GPA Calculator] Invalid grade mapping for grade: ${course.grade}`);
            }
        }
    }

    // Prevent Division by Zero & NaN
    if (totalCredits === 0) {
        console.debug("[GPA Calculator] calculateSemesterGPA: Total credits are zero, returning 0.00 to prevent NaN.");
        return 0.00;
    }

    const sgpa = totalQualityPoints / totalCredits;
    
    // Round to 2 decimal places properly using Number.EPSILON to handle JS floating point quirks safely
    return Math.round((sgpa + Number.EPSILON) * 100) / 100;
}

/**
 * Calculates Cumulative GPA (CGPA) from all semesters.
 * 
 * @param {Array} allSemesters - Array of semester arrays: [ [{credits: 3, grade: 'A'}], [{...}] ]
 * @returns {number} The calculated CGPA rounded to 2 decimal places. Returns 0.00 if unable to calculate.
 */
export function calculateCGPA(allSemesters) {
    if (!Array.isArray(allSemesters) || allSemesters.length === 0) {
        console.warn("[GPA Calculator] calculateCGPA: Input is empty or not an array.");
        return 0.00;
    }

    let totalCumulativePoints = 0;
    let totalCumulativeCredits = 0;

    for (let i = 0; i < allSemesters.length; i++) {
        const semester = allSemesters[i];
        if (Array.isArray(semester)) {
            for (let j = 0; j < semester.length; j++) {
                const course = semester[j];
                if (isValidCourse(course)) {
                    const gradePoint = getGradePoint(course.grade);
                    if (gradePoint !== null) {
                        totalCumulativePoints += (course.credits * gradePoint);
                        totalCumulativeCredits += course.credits;
                    }
                }
            }
        }
    }

    // Prevent Division by Zero & NaN
    if (totalCumulativeCredits === 0) {
        console.debug("[GPA Calculator] calculateCGPA: Total cumulative credits are zero, returning 0.00 to prevent NaN.");
        return 0.00;
    }

    const cgpa = totalCumulativePoints / totalCumulativeCredits;
    
    // Round to 2 decimal places safely
    return Math.round((cgpa + Number.EPSILON) * 100) / 100;
}

/* 
========================================================================
SAMPLE TEST DATA EXAMPLES
========================================================================

// Example 1: Calculating SGPA for a single semester
const sampleSemester1 = [
    { name: "Programming Fundamentals", credits: 4, grade: "A" },  // Quality Points: 4 * 4.0 = 16.00
    { name: "Calculus", credits: 3, grade: "B-" },                 // Quality Points: 3 * 2.67 = 8.01
    { name: "English", credits: 3, grade: "Invalid" },             // Skipped safely by validator!
];
// expected calculateTotalCredits(sampleSemester1) => 7 (English object is safely skipped)
// expected calculateSemesterGPA(sampleSemester1) => (16.00 + 8.01) / 7 = 24.01 / 7 = 3.43


// Example 2: Calculating CGPA spanning multiple semesters
const sampleSemester2 = [
    { name: "Object Oriented Programming", credits: 4, grade: "B+" }, // Quality Points: 4 * 3.33 = 13.32
    { name: "Physics", credits: 3, grade: "C" },                      // Quality Points: 3 * 2.0 = 6.00
];

const allSemesters = [sampleSemester1, sampleSemester2];

// expected CGPA Math:
// Total Valid Credits = 7 (from sem 1) + 7 (from sem 2) = 14
// Total Quality Points = 24.01 (from sem 1) + 19.32 (from sem 2) = 43.33
// calculateCGPA(allSemesters) => 43.33 / 14 = 3.09
*/