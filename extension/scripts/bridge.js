/**
 * FlixPlus bridge — isolated world, document_start.
 * - mirrors chrome.storage settings into localStorage so the page-world hook
 *   can read them synchronously on the next load, and pushes live updates
 * - collects reports from the page world into a shared state object
 * - answers the popup (state queries, Netflix debug commands)
 */
(() => {
    'use strict';
    const { DEFAULTS, STORAGE_KEY, MSG_PAGE, MSG_BRIDGE } = globalThis.FLIXPLUS;

    // Shared with enhancer.js / overlay.js (same isolated world).
    const state = (globalThis.FlixPlusState = {
        settings: { ...DEFAULTS },
        page: {},          // ready / drm / profiles / stream reports
        listeners: new Set(),
    });

    const toPage = (type, data) => window.postMessage({ source: MSG_BRIDGE, type, data }, location.origin);
    const notify = () => state.listeners.forEach((fn) => { try { fn(state); } catch (e) { console.error(e); } });

    function apply(settings) {
        state.settings = { ...DEFAULTS, ...settings };
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.settings)); } catch { /* storage blocked */ }
        toPage('settings', state.settings);
        notify();
    }

    chrome.storage.sync.get(DEFAULTS).then(apply);
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'sync') return;
        const next = { ...state.settings };
        for (const [k, { newValue }] of Object.entries(changes)) next[k] = newValue;
        apply(next);
    });

    window.addEventListener('message', (e) => {
        if (e.source !== window || e.data?.source !== MSG_PAGE || typeof e.data.type !== 'string') return;
        state.page[e.data.type] = e.data.data;
        notify();
    });

    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
        switch (msg?.type) {
            case 'getState': {
                const v = document.querySelector('video');
                sendResponse({
                    page: state.page,
                    video: v ? { width: v.videoWidth, height: v.videoHeight } : null,
                });
                break;
            }
            case 'netflixCommand':
                toPage('command', msg.command);
                sendResponse({ ok: true });
                break;
            case 'toggleOverlay':
                globalThis.FlixPlusOverlay?.toggle();
                sendResponse({ ok: true });
                break;
            default:
                return false;
        }
        return false;
    });
})();
