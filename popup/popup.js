/**
 * popup.js
 * Modern interaction and settings persistence.
 */

document.addEventListener('DOMContentLoaded', () => {
    // Select UI elements
    const startBtn = document.getElementById('startBtn');
    const stopBtn = document.getElementById('stopBtn');
    const openGpaPreviewBtn = document.getElementById('openGpaPreviewBtn');
    const statusText = document.getElementById('statusText');
    const statusBadge = document.getElementById('statusBadge');
    
    // Inputs
    const autoSubmitCheck = document.getElementById('autoSubmitCheck');
    const dryRunCheck = document.getElementById('dryRunCheck');
    const submitDelayInput = document.getElementById('submitDelayInput');
    const delayLabel = document.getElementById('delayLabel');
    const ratingMode = document.getElementById('ratingMode');
    const speedMode = document.getElementById('speedMode');

    // Real-time slider label update
    submitDelayInput.addEventListener('input', (e) => {
        delayLabel.textContent = e.target.value;
    });

    // --- State Management ---
    
    // Load previously saved settings from chrome.storage.local
    chrome.storage.local.get(['fb_settings'], (result) => {
        if (result.fb_settings) {
            const s = result.fb_settings;
            if (s.autoSubmit !== undefined) autoSubmitCheck.checked = s.autoSubmit;
            if (s.dryRun !== undefined) dryRunCheck.checked = s.dryRun;
            if (s.submitDelay !== undefined) {
                submitDelayInput.value = s.submitDelay;
                delayLabel.textContent = s.submitDelay;
            }
            if (s.mode) ratingMode.value = s.mode;
            if (s.speed) speedMode.value = s.speed;
        } else {
            dryRunCheck.checked = false;
        }
    });

    // Save settings helper
    const saveSettings = () => {
        const settings = {
            autoSubmit: autoSubmitCheck.checked,
            dryRun: dryRunCheck.checked,
            submitDelay: parseInt(submitDelayInput.value, 10),
            mode: ratingMode.value,
            speed: speedMode.value
        };
        chrome.storage.local.set({ fb_settings: settings });
        return settings;
    };

    // Auto-save on discrete changes
    [autoSubmitCheck, dryRunCheck, ratingMode, speedMode].forEach(el => {
        el.addEventListener('change', saveSettings);
    });
    submitDelayInput.addEventListener('change', saveSettings);

    const updateUIState = (isRunning, message, isError = false) => {
        startBtn.disabled = isRunning;
        stopBtn.disabled = !isRunning;
        statusText.textContent = message;
        
        if (isRunning) {
            statusBadge.textContent = "Running";
            statusBadge.className = "status-badge running";
        } else if (isError) {
            statusBadge.textContent = "Error";
            statusBadge.className = "status-badge error";
        } else {
            statusBadge.textContent = "Idle";
            statusBadge.className = "status-badge";
        }
    };

    /**
     * Start Button Click Handler
     */
    startBtn.addEventListener('click', () => {
        const settings = saveSettings();
        
        // Pass properly crafted options to content script
        const options = {
            autoSubmit: settings.autoSubmit,
            dryRun: settings.dryRun,
            submitDelay: settings.submitDelay * 1000,
            mode: settings.mode,
            speed: settings.speed
        };
        
        updateUIState(true, `Engine active (${settings.mode}).`);

        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs.length === 0) {
                updateUIState(false, "Error: No active tabs found.", true);
                return;
            }
            const activeTab = tabs[0];
            
            // Send payload to inject context
            chrome.tabs.sendMessage(activeTab.id, { action: 'start', options: options }, (response) => {
                if(chrome.runtime.lastError) {
                    updateUIState(false, "Target page unavailable. Refresh FAST portal.", true);
                } else {
                    console.log("content.js acknowledged 'start':", response);
                }
            });
        });
    });

    /**
     * Stop Button Click Handler
     */
    stopBtn.addEventListener('click', () => {
        updateUIState(false, "Emergency Halted.");

        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs.length > 0) {
                chrome.tabs.sendMessage(tabs[0].id, { action: 'stop' });
            }
        });
    });

    openGpaPreviewBtn.addEventListener('click', () => {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            if (tabs.length === 0) {
                updateUIState(false, "Error: No active tab to scan.", true);
                return;
            }

            const activeTab = tabs[0];
            chrome.tabs.sendMessage(activeTab.id, { action: 'scanGpaSnapshot' }, (response) => {
                const previewUrl = chrome.runtime.getURL('gpa-preview.html');

                if (chrome.runtime.lastError) {
                    updateUIState(false, "Open FAST portal first, then refresh the page.", true);
                    window.open(previewUrl, '_blank', 'noopener,noreferrer');
                    return;
                }

                console.log('gpaScanner acknowledged scan:', response);
                window.open(previewUrl, '_blank', 'noopener,noreferrer');
            });
        });
    });
});
