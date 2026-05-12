/**
 * content.js
 * Injected script that interacts directly with the website's DOM.
 */

(function initFastFlexExtension() {
    console.log("[FAST FLEX] Content script loaded - Absolute Barebones V4");
    
    var ff_emergencyStop = false;
    var ff_isProcessingDOM = false;

    // --- Helper Array & String methods ---
    function ff_sleep(ms) {
        return new Promise(function(resolve) { setTimeout(resolve, ms); });
    }

    function ff_getRandomInt(min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    function ff_getRadioElements() {
        var a = Array.from(document.querySelectorAll('input[type="radio"]'));
        if (a.length > 0) return a;
        var b = Array.from(document.querySelectorAll('[role="radio"]'));
        if (b.length > 0) return b;
        return Array.from(document.querySelectorAll('.radio-option input'));
    }

    function ff_getActionButtons() {
        var btns = Array.from(document.querySelectorAll('button, input[type="submit"], input[type="button"], a[role="button"], .btn, .button, [class*="submit"], [class*="next"]'));
        var results = [];
        
        for (var i=0; i<btns.length; i++) {
            var btn = btns[i];
            if (!btn) continue;
            var ariaLabel = typeof btn.getAttribute === 'function' ? btn.getAttribute('aria-label') : '';
            var text = (btn.innerText || btn.value || btn.title || ariaLabel || btn.textContent || '').trim().toLowerCase();
            
            var keywords = ['next', 'proceed', 'continue', 'submit', 'save', 'evaluate', 'finish', 'confirm'];
            for (var k=0; k<keywords.length; k++) {
                if (text.indexOf(keywords[k]) !== -1) {
                    results.push(btn);
                    break;
                }
            }
        }
        return results;
    }

    async function ff_waitForRadios() {
        var startTime = Date.now();
        while (Date.now() - startTime < 5000) {
            if (ff_emergencyStop) return [];
            var radios = ff_getRadioElements();
            if (radios.length > 0) return radios;
            await ff_sleep(300);
        }
        return [];
    }

    async function ff_waitForButtons() {
        var startTime = Date.now();
        while (Date.now() - startTime < 2000) {
            var btns = ff_getActionButtons();
            if (btns.length > 0) return btns;
            await ff_sleep(200);
        }
        return [];
    }

    function ff_parseRadioGroups(radioElements) {
        var groups = {};
        var unknownCounter = 0;

        for (var i=0; i<radioElements.length; i++) {
            var radio = radioElements[i];
            
            if (radio.disabled) continue;
            if (radio.getBoundingClientRect && radio.getBoundingClientRect().height === 0) continue;
            
            var groupIdentifier = radio.name;
            if (!groupIdentifier && typeof radio.getAttribute === 'function') {
                groupIdentifier = radio.getAttribute('aria-label') || radio.getAttribute('aria-labelledby');
            }
            if (!groupIdentifier && radio.closest) {
                var parentRow = radio.closest('tr, .question-card, .radio-group, [role="radiogroup"]');
                if (parentRow) {
                    var textNodes = Array.from(parentRow.querySelectorAll('th, td, span, label, p'))
                      .map(function(n) { return n.innerText ? n.innerText.trim() : ''; })
                      .filter(function(t) { return t.length > 5; });
                    if (textNodes.length > 0) groupIdentifier = textNodes[0].substring(0, 30);
                }
            }
            if (!groupIdentifier) {
                groupIdentifier = "unknown_group_" + (unknownCounter++);
            }

            if (!groups[groupIdentifier]) {
                groups[groupIdentifier] = [];
            }
            groups[groupIdentifier].push(radio);
        }
        return groups;
    }

    function ff_detectFeedbackForm() {
        if (ff_isProcessingDOM) return;
        ff_isProcessingDOM = true;

        try {
            var formRadios = ff_getRadioElements();
            if (formRadios.length > 0) {
                console.log("[FAST FLEX] Form Found. Valid Radios on page: " + formRadios.length);
            }
        } catch(e) {
        } finally {
            ff_isProcessingDOM = false;
        }
    }

    async function ff_simulateHumanInteraction(element, dryRun, speedMode) {
        if(!element || !element.getBoundingClientRect) return;
        var rect = element.getBoundingClientRect();
        var inView = (rect.top >= 0 && rect.left >= 0 && rect.bottom <= (window.innerHeight || document.documentElement.clientHeight));
        
        if (!inView && typeof element.scrollIntoView === 'function') {
            element.scrollIntoView({ behavior: 'smooth', block: 'center' });
            await ff_sleep(400); 
        }

        if (dryRun) return;

        try {
            if (typeof element.click === 'function') {
                element.click();
            }
            if (!element.checked) {
                element.checked = true;
                if (typeof Event !== 'undefined') {
                    element.dispatchEvent(new Event('change', { bubbles: true }));
                }
            }
        } catch(err) {
            console.error("[FAST FLEX] Click exception:", err);
        }
    }

    async function ff_handleNavigationAndSubmit(dryRun) {
        console.log("[FAST FLEX] Looking for Next/Submit...");
        var buttons = await ff_waitForButtons();
        
        var nextBtn = null;
        var submitBtn = null;

        for (var i=0; i<buttons.length; i++) {
            var btn = buttons[i];
            if (typeof btn.hasAttribute === 'function' && btn.hasAttribute('disabled')) continue;
            var text = (btn.innerText || btn.textContent || btn.value || '').toLowerCase();
            
            if (text.indexOf('submit') !== -1 || text.indexOf('save') !== -1 || text.indexOf('finish') !== -1) {
                submitBtn = btn;
            } else if (text.indexOf('next') !== -1 || text.indexOf('proceed') !== -1 || text.indexOf('continue') !== -1) {
                nextBtn = btn;
            }
        }

        if (nextBtn) {
            console.log("[FAST FLEX] Transitioning (Next)");
            if (!dryRun && typeof nextBtn.click === 'function') nextBtn.click();
        } else if (submitBtn) {
            console.log("[FAST FLEX] Final Submit detected.");
            if (!dryRun) {
                var isConfirmed = confirm("All answers are filled.\nWarning: Auto-submit is ON.\n\nSubmit the final course feedback?");
                if (isConfirmed && typeof submitBtn.click === 'function') submitBtn.click();
            }
        } else {
            console.log("[FAST FLEX] No navigation buttons found.");
        }
    }

    function ff_determineChoiceIndex(optionsCount, mode) {
        if (optionsCount === 0) return -1;
        switch (mode) {
            case 'highest': return 0; 
            case 'medium': return Math.floor(optionsCount / 2); 
            case 'random': return Math.min(3, Math.floor(Math.random() * optionsCount)); 
            default: return 0;
        }
    }

    async function ff_fillFeedback(options) {
        ff_emergencyStop = false;
        options = options || {};
        var mode = options.mode || 'highest';
        var autoSubmit = options.autoSubmit || false;
        var dryRun = options.dryRun !== undefined ? options.dryRun : true;
        var speed = options.speed || 'natural';
        
        console.log("[FAST FLEX] Autofill started - Mode: " + mode);
        
        var radioElements = await ff_waitForRadios();
        if (radioElements.length === 0) {
            console.warn("[FAST FLEX] AutoFill Error: Timeout reached. No radio inputs.");
            return;
        }

        var groups = ff_parseRadioGroups(radioElements);
        var questionNames = Object.keys(groups);

        for (var i = 0; i < questionNames.length; i++) {
            if (ff_emergencyStop) return;

            var name = questionNames[i];
            var optionsNodes = groups[name];
            
            var isAnswered = false;
            for(var j=0; j<optionsNodes.length; j++){
                if(optionsNodes[j].checked) { isAnswered = true; break;}
            }

            if (!isAnswered) {
                var choiceIndex = ff_determineChoiceIndex(optionsNodes.length, mode);
                if (choiceIndex >= 0 && choiceIndex < optionsNodes.length) {
                    await ff_simulateHumanInteraction(optionsNodes[choiceIndex], dryRun, speed);
                    console.log("[FAST FLEX] Q" + (i+1) + " answered.");
                }

                var delay = (speed === 'fast') ? 100 : (speed === 'slow' ? 600 : 300);
                await ff_sleep(delay);
            }
        }

        console.log("[FAST FLEX] Autofill loop done.");
        if (ff_emergencyStop) return;

        if (autoSubmit) {
            await ff_sleep(2000);
            await ff_handleNavigationAndSubmit(dryRun);
        }
    }

    // --- Message Listener ---
    try { chrome.runtime.onMessage.removeListener(); } catch(e) {}

    chrome.runtime.onMessage.addListener(function(request, sender, sendResponse) {
        if (request.action === 'start') {
            ff_fillFeedback(request.options || {}).catch(function(e) { console.error("[FAST FLEX]", e); });
            sendResponse({ status: 'started' });
        } else if (request.action === 'stop') {
            ff_emergencyStop = true;
            sendResponse({ status: 'stopped' });
        }
        return true; 
    });

    console.log("[FAST FLEX] Injected and ready.");
    setTimeout(ff_detectFeedbackForm, 1000);
})();