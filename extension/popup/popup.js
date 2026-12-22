// FlixPlus popup controller
(() => {
    'use strict';
    const { DEFAULTS, PRESETS } = globalThis.FLIXPLUS;
    const ENHANCER_KEYS = ['sharpness', 'contrast', 'saturation', 'brightness'];
    const STREAM_KEYS = new Set(['resolution', 'injectProfiles', 'maxBitrate', 'hardwareDrm', 'surroundAudio']);
    const $ = (id) => document.getElementById(id);

    let settings = { ...DEFAULTS };
    let netflixTab = null;

    $('version').textContent = `v${chrome.runtime.getManifest().version}`;

    function render() {
        for (const [key, value] of Object.entries(settings)) {
            const input = $(key);
            if (!input) continue;
            if (input.type === 'checkbox') input.checked = !!value;
            else input.value = value;
            const out = document.querySelector(`output[for="${key}"]`);
            if (out) out.textContent = `${value}${out.dataset.unit || ''}`;
        }
        document.querySelectorAll('.preset').forEach((b) => {
            const on = b.dataset.preset === settings.preset;
            b.classList.toggle('active', on);
            b.setAttribute('aria-checked', String(on));
        });
        document.body.classList.toggle('enhancer-off', !settings.enhance);
    }

    const save = (patch) => {
        Object.assign(settings, patch);
        render();
        return chrome.storage.sync.set(patch);
    };

    // Toggles and select
    document.querySelectorAll('input[type="checkbox"], select').forEach((input) => {
        input.addEventListener('change', () => {
            save({ [input.id]: input.type === 'checkbox' ? input.checked : input.value });
            if (STREAM_KEYS.has(input.id)) {
                $('footerMsg').textContent = 'Saved. Reload the Netflix tab to apply.';
            }
        });
    });

    // Sliders: update the label right away and save with a short debounce (storage.sync write limits).
    let sliderTimer = null;
    const pending = {};
    ENHANCER_KEYS.forEach((key) => {
        $(key).addEventListener('input', (e) => {
            pending[key] = Number(e.target.value);
            Object.assign(settings, pending, { preset: 'custom' });
            render();
            clearTimeout(sliderTimer);
            sliderTimer = setTimeout(() => {
                chrome.storage.sync.set({ ...pending, preset: 'custom' });
                for (const k in pending) delete pending[k];
            }, 120);
        });
    });

    document.querySelectorAll('.preset').forEach((b) => {
        b.addEventListener('click', () => save({ preset: b.dataset.preset, enhance: true, ...PRESETS[b.dataset.preset] }));
    });

    // Tools
    document.querySelectorAll('.debug-btn').forEach((b) => {
        b.addEventListener('click', async () => {
            if (!netflixTab) return;
            const action = b.dataset.action;
            const msg = action === 'overlay' ? { type: 'toggleOverlay' } : { type: 'netflixCommand', command: action };
            try {
                await chrome.tabs.sendMessage(netflixTab.id, msg);
            } catch {
                $('footerMsg').textContent = 'Reload the Netflix tab, then try again.';
            }
        });
    });

    async function refreshStatus() {
        const card = $('statusCard');
        const dot = card.querySelector('.status-dot');
        if (!netflixTab) {
            dot.classList.remove('active');
            $('statusTitle').textContent = 'Not on Netflix';
            $('statusMsg').textContent = 'Open netflix.com to use FlixPlus.';
            document.querySelectorAll('.debug-btn').forEach((b) => { b.disabled = true; });
            return;
        }
        try {
            const s = await chrome.tabs.sendMessage(netflixTab.id, { type: 'getState' });
            dot.classList.add('active');
            $('statusTitle').textContent = s.page?.ready ? 'Active on Netflix' : 'Active (reload to enable stream unlock)';
            $('statusMsg').textContent = '';
            $('stats').hidden = false;
            $('statPlaying').textContent = s.video?.width ? `${s.video.width}×${s.video.height}` : 'Nothing playing';
            const st = s.page?.stream;
            const pr = s.page?.probe;
            $('statStream').textContent = st?.height
                ? `${st.width}×${st.height}${st.kbps ? ` · ${(st.kbps / 1000).toFixed(1)} Mbps` : ''}`
                : pr?.manifests ? 'Seen, but no resolutions listed'
                : pr?.unmatched ? 'Unknown manifest format'
                : 'Waiting for manifest';
            $('statProfiles').textContent = s.page?.profiles
                ? `+${s.page.profiles.added} (of ${s.page.profiles.total})`
                : 'Request not seen';
            $('statDrm').textContent = s.page?.drm
                ? (s.page.drm.robustness === 'HW_SECURE_ALL' ? 'Hardware (L1)' : 'Software')
                : '—';
        } catch {
            dot.classList.remove('active');
            $('statusTitle').textContent = 'Reload the Netflix tab';
            $('statusMsg').textContent = 'FlixPlus was installed or updated after this tab was opened.';
        }
    }

    (async () => {
        settings = await chrome.storage.sync.get(DEFAULTS);
        render();
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        netflixTab = tab?.url?.startsWith('https://www.netflix.com/') ? tab : null;
        refreshStatus();
        setInterval(refreshStatus, 2000);
    })();
})();
