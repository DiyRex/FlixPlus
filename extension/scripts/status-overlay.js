/**
 * FlixPlus status overlay — isolated world. Shows measured values only:
 * source/display resolution, upscale factor, fps, dropped frames, the stream
 * Netflix offered (from the manifest), DRM level and enhancer state.
 * Toggle: Ctrl+Alt+Shift+F or the popup.
 */
(() => {
    'use strict';
    const state = globalThis.FlixPlusState;
    const enh = () => globalThis.FlixPlusEnhancerInfo || {};

    const ROWS = [
        ['source', 'Source'],
        ['display', 'Display'],
        ['scale', 'Upscale'],
        ['fps', 'Frame rate'],
        ['dropped', 'Dropped frames'],
        ['stream', 'Best stream offered'],
        ['profiles', 'Profiles added'],
        ['drm', 'DRM'],
        ['enhancer', 'Enhancer'],
    ];

    let root = null, values = {}, timer = null;
    let fpsSample = { frames: 0, time: 0, fps: null };

    const el = (tag, cls, text) => {
        const n = document.createElement(tag);
        if (cls) n.className = cls;
        if (text != null) n.textContent = text;
        return n;
    };

    function build() {
        root = el('div');
        root.id = 'flixplus-overlay';
        const header = el('div', 'flixplus-header');
        const close = el('button', 'flixplus-close', '×');
        close.type = 'button';
        close.setAttribute('aria-label', 'Close');
        close.addEventListener('click', hide);
        header.append(el('span', 'flixplus-title', 'FlixPlus'), close);

        const content = el('div', 'flixplus-content');
        for (const [key, label] of ROWS) {
            const row = el('div', 'flixplus-section');
            values[key] = el('div', 'flixplus-value', '—');
            row.append(el('div', 'flixplus-label', label), values[key]);
            content.append(row);
        }
        const footer = el('div', 'flixplus-footer');
        footer.append(el('div', 'flixplus-hint', 'Ctrl+Alt+Shift+E toggles enhancer · Ctrl+Alt+Shift+D Netflix stats'));
        root.append(header, content, footer);
        document.body.append(root);
        draggable(root, header);
    }

    function draggable(node, handle) {
        handle.addEventListener('pointerdown', (e) => {
            if (e.target.closest('button')) return;
            const startX = e.clientX - node.offsetLeft, startY = e.clientY - node.offsetTop;
            const move = (ev) => {
                node.style.left = `${ev.clientX - startX}px`;
                node.style.top = `${ev.clientY - startY}px`;
                node.style.right = 'auto';
            };
            const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
            addEventListener('pointermove', move);
            addEventListener('pointerup', up);
        });
    }

    const label = (h) => (h >= 2160 ? '4K' : h >= 1440 ? 'QHD' : h >= 1080 ? 'FHD' : h >= 720 ? 'HD' : 'SD');
    const set = (key, text, good) => {
        values[key].textContent = text;
        values[key].classList.toggle('good', !!good);
    };

    function refresh() {
        const v = document.querySelector('video');
        const p = state.page;
        if (!v || !v.videoWidth) {
            set('source', 'No video playing');
        } else {
            set('source', `${v.videoWidth}×${v.videoHeight} (${label(v.videoHeight)})`, v.videoHeight >= 1080);
            const r = v.getBoundingClientRect();
            const dpr = devicePixelRatio;
            set('display', `${Math.round(r.width * dpr)}×${Math.round(r.height * dpr)} px`);
            const scale = Math.min(r.width * dpr / v.videoWidth, r.height * dpr / v.videoHeight);
            set('scale', `${scale.toFixed(2)}×`);

            const q = v.getVideoPlaybackQuality?.();
            if (q) {
                const now = performance.now();
                if (fpsSample.time) {
                    fpsSample.fps = ((q.totalVideoFrames - fpsSample.frames) * 1000) / (now - fpsSample.time);
                }
                fpsSample = { frames: q.totalVideoFrames, time: now, fps: fpsSample.fps };
                set('fps', fpsSample.fps != null && !v.paused ? `${fpsSample.fps.toFixed(1)} fps` : '—');
                const pct = q.totalVideoFrames ? (100 * q.droppedVideoFrames) / q.totalVideoFrames : 0;
                set('dropped', `${q.droppedVideoFrames} (${pct.toFixed(2)}%)`, pct < 0.5);
            }
        }

        const s = p.stream;
        set('stream', s ? [s.width && s.height ? `${s.width}×${s.height}` : null, s.kbps ? `${(s.kbps / 1000).toFixed(1)} Mbps` : null, s.profile].filter(Boolean).join(' · ') : 'Waiting for manifest', s?.height >= 1080);
        set('profiles', p.profiles ? `+${p.profiles.added} (of ${p.profiles.total})` : p.ready ? 'Not requested yet' : 'Hook not loaded');
        set('drm', p.drm ? `${p.drm.keySystem.replace(/^com\./, '')}${p.drm.robustness === 'HW_SECURE_ALL' ? ' · hardware' : ''}` : '—', p.drm?.robustness === 'HW_SECURE_ALL');

        const e = enh();
        const st = state.settings;
        set('enhancer', st.enhance && e.active ? `${st.preset} · σ ${e.sigma.toFixed(2)} · ${Math.round(e.amount * 100)}%` : 'Off', st.enhance && e.active);
    }

    function show() {
        if (!root) build();
        root.style.display = 'block';
        refresh();
        timer ??= setInterval(refresh, 1000);
    }

    function hide() {
        if (root) root.style.display = 'none';
        clearInterval(timer);
        timer = null;
    }

    const toggle = () => (root?.style.display === 'block' ? hide() : show());

    document.addEventListener('keydown', (e) => {
        if (e.ctrlKey && e.altKey && e.shiftKey && e.code === 'KeyF') {
            e.preventDefault();
            toggle();
        }
    }, true);

    globalThis.FlixPlusOverlay = { show, hide, toggle };
})();
