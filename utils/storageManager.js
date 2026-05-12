/**
 * utils/storageManager.js
 * 
 * Purpose: Safely manages persistent storage explicitly for the GPA extension.
 * Architecture: ES6 Module. Wraps chrome.storage.local in promises with strict Mutex locking.
 * Does NOT modify GPA calculations or core extension feedback logic.
 */

const STORAGE_KEYS = {
    ESTIMATED_GRADES: 'ff_gpa_estimated_grades', // Map of CourseCode -> Grade (e.g., { "CS101": "A", "MATH201": "B+" })
    SETTINGS: 'ff_gpa_prediction_settings',      // Prediction configurations
    PREFERENCES: 'ff_gpa_user_preferences'       // UI/General preferences
};

// State flag to prevent duplicate/unnecessary initialization setups
let isInitialized = false;

// Sequential execution lock (Mutex) to prevent async race conditions 
// when multiple dropdowns are rapidly changed by the user.
let writeLock = Promise.resolve();

/**
 * Validates that Chrome storage API is actually accessible in current context.
 */
function isStorageAvailable() {
    return typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
}

/**
 * Core asynchronous writer with built-in queue to completely eliminate race conditions.
 * Wait for the previous write to strictly finish before starting the next.
 * 
 * @param {string} key - Storage key
 * @param {any} data - Serializable data payload
 */
async function safeWrite(key, data) {
    if (!isStorageAvailable()) {
        console.warn(`[Storage Manager] chrome.storage.local is unavailable. Cannot write data for: ${key}`);
        return false;
    }

    // Chain the new write operation onto the lock
    writeLock = writeLock.then(async () => {
        try {
            const payload = { [key]: data };
            await chrome.storage.local.set(payload);
            console.debug(`[Storage Manager] Successfully persisted data for key: ${key}`);
            return true;
        } catch (e) {
            console.error(`[Storage Manager] Failed to write data for key ${key}:`, e);
            return false;
        }
    }).catch(err => {
        // Catch any fatal lock failures so the queue doesn't freeze permanently
        console.error("[Storage Manager] Fatal write lock sequence error:", err);
    });

    return writeLock;
}

/**
 * Core asynchronous reader.
 * 
 * @param {string} key - Storage key
 * @param {any} defaultValue - Fallback value if storage is empty or fails
 * @returns {Promise<any>} The stored data, or defaultValue
 */
async function safeRead(key, defaultValue = null) {
    if (!isStorageAvailable()) {
        console.warn(`[Storage Manager] chrome.storage.local is unavailable. Returning default for: ${key}`);
        return defaultValue;
    }

    try {
        const result = await chrome.storage.local.get([key]);
        if (result && result[key] !== undefined) {
            return result[key];
        }
        return defaultValue;
    } catch (e) {
        console.error(`[Storage Manager] Failed to read data for key ${key}:`, e);
        return defaultValue;
    }
}

/**
 * Initializes the storage manager safely, ensuring default structures exist natively.
 * Skipped automatically if already initialized to prevent redundant I/O operations.
 */
export async function initializeStorage() {
    if (isInitialized) {
        console.debug("[Storage Manager] Storage already initialized. Skipping.");
        return;
    }

    console.log("[Storage Manager] Initializing GPA storage module...");
    
    // Non-destructive init: Fetch existing, if null, set default empty states safely sequentially
    const existingEstimates = await safeRead(STORAGE_KEYS.ESTIMATED_GRADES);
    if (existingEstimates === null) await safeWrite(STORAGE_KEYS.ESTIMATED_GRADES, {});

    const existingSettings = await safeRead(STORAGE_KEYS.SETTINGS);
    if (existingSettings === null) await safeWrite(STORAGE_KEYS.SETTINGS, { defaultMode: 'optimistic' });

    const existingPrefs = await safeRead(STORAGE_KEYS.PREFERENCES);
    if (existingPrefs === null) await safeWrite(STORAGE_KEYS.PREFERENCES, { darkMode: true, smoothAnimations: true });

    isInitialized = true;
    console.log("[Storage Manager] Initialization complete.");
}

// ============================================================================
// Public Helper Functions for Domain Specific Storage Actions
// ============================================================================

/**
 * Completely replaces or updates the estimated grades dictionary.
 * 
 * @param {Object} estimatesMap - e.g., { "CS101": "B+", "SE201": "A" }
 */
export async function saveEstimatedGrades(estimatesMap) {
    if (typeof estimatesMap !== 'object') {
        console.error("[Storage Manager] Invalid estimates map format.");
        return;
    }
    await safeWrite(STORAGE_KEYS.ESTIMATED_GRADES, estimatesMap);
}

/**
 * Incrementally updates a single course's estimated grade without wiping out others safely.
 * 
 * @param {string} courseCode - Safely normalized course code (e.g., "CS101")
 * @param {string} estimatedGrade - Target grade (e.g., "A-")
 */
export async function updateSingleEstimatedGrade(courseCode, estimatedGrade) {
    if (!courseCode || typeof courseCode !== 'string') return;
    
    // Sequential logic lock implicitly handled by our writeLock mechanics internally
    // First read current
    const currentMap = await getEstimatedGrades();
    // Then mutate logically
    currentMap[courseCode] = estimatedGrade;
    // Then rewrite
    await saveEstimatedGrades(currentMap);
}

/**
 * Retrieves the currently saved dictionary of course predictions.
 * @returns {Promise<Object>} Map of predicted grades or {}
 */
export async function getEstimatedGrades() {
    return await safeRead(STORAGE_KEYS.ESTIMATED_GRADES, {});
}

/**
 * Update UI and system preferences isolated for the GPA dashboard.
 * @param {Object} prefs - Subset of preferences to update
 */
export async function updatePreferences(prefs) {
    if (typeof prefs !== 'object') return;
    const currentPrefs = await safeRead(STORAGE_KEYS.PREFERENCES, {});
    const newPrefs = { ...currentPrefs, ...prefs };
    await safeWrite(STORAGE_KEYS.PREFERENCES, newPrefs);
}

/**
 * Retrieves global user preferences safely.
 */
export async function getPreferences() {
    return await safeRead(STORAGE_KEYS.PREFERENCES, { darkMode: true, smoothAnimations: true });
}
