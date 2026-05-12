/**
 * background.js  — UPDATED
 *
 * Service Worker for the FAST Flex extension (Manifest V3).
 *
 * New responsibility: relay "gpaSnapshotUpdated" messages from the content
 * script (gpaScanner.js) to any open GPA Preview tabs, so they auto-refresh
 * without needing the user to re-open the preview.
 */

console.log('[FAST Flex] Background service worker loaded.');

// ── Extension install / update ────────────────────────────────────────────────
chrome.runtime.onInstalled.addListener((details) => {
    console.log('[FAST Flex] Installed/updated:', details.reason);
    chrome.storage.local.set({ status: 'idle' });
});

// ── Message relay ─────────────────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {

    // Relay snapshot-updated events to all extension pages (e.g. the preview tab)
    if (message && message.action === 'gpaSnapshotUpdated') {
        console.log('[FAST Flex] New GPA snapshot received from content script. Relaying to preview pages…');

        // Broadcast to all extension pages currently open
        chrome.runtime.sendMessage(message).catch(() => {
            // No listener open — that's fine (preview page not open yet)
        });

        sendResponse({ received: true });
        return true;
    }

    sendResponse({ received: true });
});
