# FAST Flex Feedback Assistant

A Chrome Extension (Manifest V3) specifically built to assist with course feedback automation on the FAST NUCES university portal: `flexstudent.nu.edu.pk`.

## Current State

This extension provides a **Live GPA Calculator** that automatically extracts your transcript data from the FLEX portal and provides real-time GPA calculations, course management, and grade estimation features.

**Key Features Implemented:**
- ✅ Automatic transcript extraction from FLEX portal
- ✅ Live GPA calculator (CGPA, semester GPA, projected GPA)
- ✅ Course grade estimation with weighted GPA preview
- ✅ Historical semester tracking (oldest to newest)
- ✅ Auto-refresh when grades change on portal
- ✅ In-progress course detection and tracking
- ✅ Persistent estimated grades storage
- ✅ Transparent logging for debugging

## Folder Structure

- `/manifest.json`: Extension configuration (Manifest V3) with permissions and content scripts.
- `/popup/`: Extension popup UI
  - `popup.html`: Popup interface with quick access buttons
  - `popup.css`: Popup styling
  - `popup.js`: Popup functionality and feedback form
- `/scripts/`: Core extension logic
  - `background.js`: Service worker managing extension lifecycle
  - `content.js`: FLEX portal integration and page monitoring
  - `gpaScanner.js`: **Transcript extraction** - Scans FLEX transcript tables, detects semesters, stores snapshot to chrome.storage
- `/styles/`: Global stylesheets
  - `dashboard.css`: GPA preview dashboard styling
  - `charts.css`: Chart component styling
- `/ui/`: UI component managers
  - `dashboard.js`: Dashboard rendering and management
  - `chartManager.js`: GPA chart visualization
  - `predictor.js`: Grade estimation and GPA projection logic
- `/utils/`: Utility functions
  - `gpaCalculator.js`: GPA calculation formulas (semester GPA, CGPA, etc)
  - `gpaMapping.js`: Grade-to-GPA point mapping
  - `repeatHandler.js`: Course repeat detection and handling
  - `storageManager.js`: chrome.storage.local wrapper with mutex locking
  - `transcriptParser.js`: Alternative transcript parsing utility
- `/gpa-preview.html`: Standalone GPA calculator page (opens in new tab)
- `/gpa-preview.js`: GPA preview page logic and rendering
- `/DEBUG_FIXES_APPLIED.md`: Documentation of debugging and fixes applied

## Technologies Used

- HTML5 / CSS3 / ES6 Javascript
- Chrome Extension API (Manifest V3 format)
- Chart.js (for GPA visualization)
- Async storage with mutex locking

## How to Load the Extension in Chrome (Unpacked)

1. Open Google Chrome.
2. Navigate to `chrome://extensions/` in your address bar.
3. Toggle the **Developer mode** switch in the top right corner.
4. Click the **Load unpacked** button.
5. Select the `Course Feedback` directory (the root folder containing `manifest.json`).

## How to Test the Extension

### Initial Setup
1. Open Google Chrome.
2. Navigate to `chrome://extensions/` in your address bar.
3. Toggle the **Developer mode** switch in the top right corner.
4. Click the **Load unpacked** button.
5. Select the extension folder (the one containing `manifest.json`).

### Testing the GPA Calculator

1. Navigate to `https://flexstudent.nu.edu.pk/` and go to your **Transcript** page.
2. Wait for the page to fully load. The extension will automatically extract your transcript data.
3. Open DevTools (F12) and check the **Console** tab for `[GPA Scanner]` logs showing:
   - Tables found
   - Semesters detected
   - Snapshot stored successfully
4. Click the extension icon → **Open GPA Preview** button.
5. The GPA Calculator page will open in a new tab showing:
   - Your actual semesters and courses from FLEX
   - Current semester with in-progress courses
   - Real-time GPA calculations (CGPA, semester GPA, projected GPA)
   - Grade estimation for in-progress courses
   - Historical semester summary

### Debugging

**To see detailed logging:**
1. Open DevTools (F12) on the FLEX transcript page
2. Look for logs starting with `[GPA Scanner]` and `[GPA Preview]`
3. These logs show every step of data extraction and loading

**To check stored data:**
1. DevTools → **Application** → **Extension Storage** → **chrome.storage**
2. Look for key: `ff_gpa_live_snapshot`
3. Should contain: semesters array, CGPA, current semester

**To refresh data:**
1. Return to FLEX transcript page
2. Wait 30 seconds for automatic rescan OR
3. Open extension popup and look for manual refresh options

**If no real data shows:**
1. Check console for errors
2. Ensure you're on the actual FLEX transcript page (https://flexstudent.nu.edu.pk/...)
3. Check if `ff_gpa_live_snapshot` exists in chrome.storage
4. Clear storage and try again: `chrome.storage.local.clear()`

## GPA Calculator Features

### Live Transcript Extraction
- Automatically scans the FLEX transcript table on page load
- Detects all semesters (oldest to newest, bottom to top on page)
- Extracts course codes, titles, credits, and grades
- Identifies in-progress courses (grade = N/A)
- Stores snapshot to `chrome.storage.local` for offline access

### GPA Calculations
- **CGPA (Cumulative GPA)**: Overall average across all semesters
- **Semester GPA**: GPA for current/specific semester
- **Projected GPA**: Estimated CGPA after completing in-progress courses
- **Credit Tracking**: Total credits completed and in progress

### Grade Estimation
- **Estimated Grades**: Enter predicted grades for in-progress courses
- **Live Preview**: See projected GPA with estimated grades applied
- **Weighted Calculation**: GPA considers course credits (4-credit course weighs more)
- **Persistent Storage**: Estimated grades saved to browser storage

### Course Management
- **Repeat Handling**: Identifies retaken courses (marks superseded grades)
- **Filter Options**: View all semesters or focus on current semester
- **Course Statistics**: See how many courses have grades vs in-progress

### Auto-Sync Features
- **Live Updates**: When you refresh grades on FLEX, preview auto-updates
- **Periodic Scanning**: Checks for transcript changes every 30 seconds
- **DOM Mutation Watching**: Detects AJAX updates to grades in real-time

## Recent Updates & Fixes

### Data Pipeline Transparency (Latest)
- ✅ Removed all hardcoded demo/fallback data
- ✅ Added comprehensive console logging for debugging
- ✅ Clear error messages when data unavailable (not silent failures)
- ✅ Retry mechanism: Scanner retries up to 5 times to find transcript table
- ✅ Storage staleness check: Warns if data >24 hours old
- ✅ Improved injection timing: Better chance to catch dynamically loaded content

### Semester Selection Fix
- ✅ Fixed to always select LAST semester (most recent) based on DOM order
- ✅ Removed unreliable name-based semester comparison
- ✅ Works with any semester naming format (Fall 2024, Spring-2025, SEM-I, etc)

### Course Property Handling
- ✅ Handles multiple property names: `.courses`, `.subjects`, `.rows`, `.entries`
- ✅ Defensive null checking throughout
- ✅ Proper error messages if parsing fails

See `DEBUG_FIXES_APPLIED.md` for complete technical details of all fixes.

## Known Limitations & Future Work

- Only supports `https://flexstudent.nu.edu.pk/*` (FAST NUCES portal)
- Requires full page load of transcript before extraction
- Grade estimates stored locally (not synced with FLEX system)
- No support for course drops or withdrawal processing

## Troubleshooting

| Issue | Solution |
|-------|----------|
| Extension not injecting | Check manifest.json matches permissions and host |
| No transcript data | Visit FLEX transcript page first, wait for load, check console logs |
| Wrong semesters appearing | Clear chrome.storage.local and reload FLEX page |
| Stale data in preview | Revisit FLEX transcript page or wait for auto-sync |
| Console logs not appearing | Ensure you opened DevTools BEFORE navigating to page |

## Extension Privacy & Storage

- **Storage Location**: `chrome.storage.local` (encrypted by Chrome)
- **Data Stored**: Your transcript (semesters, courses, grades, CGPA)
- **Scope**: Only extracted on `flexstudent.nu.edu.pk` domain
- **Clearing Data**: Can be cleared via `chrome://extensions/` → Extension details → Clear data
- **No External Calls**: All data processed locally, no data sent to external servers

## Development Notes

### Key Files for GPA Calculations
- `gpa-preview.js`: Main preview page logic
- `utils/gpaCalculator.js`: GPA formulas and calculations
- `utils/gpaMapping.js`: NUCES grade-to-GPA conversion table
- `scripts/gpaScanner.js`: Transcript extraction and storage

### Adding New Features
1. **New Calculations**: Add to `gpaCalculator.js`
2. **UI Changes**: Update `gpa-preview.html` and related CSS
3. **Storage**: Use `storageManager.js` for thread-safe access
4. **Logging**: Use `console.log('[GPA Preview] message')` or `[GPA Scanner]` prefix

### Testing Changes
1. Make code changes
2. Reload extension: `chrome://extensions/` → Click reload icon
3. Clear storage if needed: `chrome.storage.local.clear()` in console
4. Revisit FLEX transcript page
5. Check console logs with appropriate `[GPA Scanner]` or `[GPA Preview]` prefix