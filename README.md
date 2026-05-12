# FAST Flex Feedback Assistant

A Chrome Extension (Manifest V3) specifically built to assist with course feedback automation on the FAST NUCES university portal: `flexstudent.nu.edu.pk`.

## Current State

This project contains the **setup and skeleton** for the extension.
*Automation logic is currently NOT implemented.*

## Folder Structure

- `/manifest.json`: Extrusion configuration and permission settings (Manifest V3).
- `/popup/`: Contains all user interface elements (HTML, CSS, JS) meant for the top-right extension popup.
- `/scripts/`: Holds internal code blocks.
  - `background.js`: App Service worker running persistently/in the background.
  - `content.js`: Main logic that gets injected into the `flexstudent.nu.edu.pk` website to monitor/manipulate DOM data.

## Technologies Used

- HTML5 / CSS3 / ES6 Javascript
- Chrome Extension API (Manifest V3 format)

## How to Load the Extension in Chrome (Unpacked)

1. Open Google Chrome.
2. Navigate to `chrome://extensions/` in your address bar.
3. Toggle the **Developer mode** switch in the top right corner.
4. Click the **Load unpacked** button.
5. Select the `Course Feedback` directory (the root folder containing `manifest.json`).

## How to Test the Extension

1. Ensure it is loaded per instructions above.
2. Open a new tab and navigate to `https://flexstudent.nu.edu.pk/`.
3. Open Chrome's Developer Tools (F12 or Ctrl+Shift+I) on that page and check the `Console` tab. You should see `FAST Flex Feedback Assistant: content.js successfully injected into page.`
4. Click the extension's icon in your browser toolbar (puzzle icon -> pin "FAST Flex Feedback Assistant" -> click it).
5. Right-click anywhere in the popup and select **Inspect** to see the popup's isolated console.
6. Click **Start Process** and **Stop Process** and observe the console logs and UI updating.
7. To see the background script activity, navigate back to `chrome://extensions/`, find the extension, and click the blue "service worker" link next to **Inspect views**. This opens the background service worker console.