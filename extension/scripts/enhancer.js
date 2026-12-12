/**
 * FlixPlus picture enhancer — isolated world.
 *
 * Netflix video is DRM-protected, so its frames cannot be read by WebGL/WebGPU
 * (FSR/Anime4K shaders only see black). Instead the filter is applied by the
 * browser compositor, which can process protected frames:
 *
 *   unsharp mask (SVG):  out = src + amount * (src - gaussian(src, sigma))
 *   colour (CSS):        contrast() saturate() brightness()
 *
 * "Adaptive" mode sizes sigma to the upscale factor (displayed px per source
 * px) so the sharpening targets real source detail instead of upscaling blur.
 */
(() => {
    'use strict';
    const state = globalThis.FlixPlusState;
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const FILTER_ID = 'flixplus-usm';

    let svg = null, blurNode = null, compositeNode = null;
    let video = null;
    let frame = 0;
    const info = (globalThis.FlixPlusEnhancerInfo = { active: false, scale: 1, sigma: 0, amount: 0 });

    function ensureFilter() {
        if (svg?.isConnected) return;
        svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('width', '0');
        svg.setAttribute('height', '0');
        svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';

        const filter = document.createElementNS(SVG_NS, 'filter');
        filter.id = FILTER_ID;
        filter.setAttribute('color-interpolation-filters', 'sRGB');
        for (const [k, v] of Object.entries({ x: '0', y: '0', width: '1', height: '1' })) filter.setAttribute(k, v);

        blurNode = document.createElementNS(SVG_NS, 'feGaussianBlur');
        blurNode.setAttribute('in', 'SourceGraphic');
        blurNode.setAttribute('edgeMode', 'duplicate');
        blurNode.setAttribute('result', 'blur');

        compositeNode = document.createElementNS(SVG_NS, 'feComposite');
        compositeNode.setAttribute('in', 'SourceGraphic');
        compositeNode.setAttribute('in2', 'blur');
        compositeNode.setAttribute('operator', 'arithmetic');
        compositeNode.setAttribute('k1', '0');
        compositeNode.setAttribute('k4', '0');

        filter.append(blurNode, compositeNode);
        svg.append(filter);
        (document.body || document.documentElement).append(svg);
    }

    function clear(v) {
        v?.style.removeProperty('filter');
        info.active = false;
    }

    function update() {
        frame = 0;
        const s = state.settings;
        if (!video?.isConnected) return;
        if (!s.enhance) return clear(video);

        const rect = video.getBoundingClientRect();
        // Displayed CSS px per source px, accounting for object-fit: contain letterboxing.
        const scale = video.videoWidth && video.videoHeight
            ? Math.min(rect.width / video.videoWidth, rect.height / video.videoHeight)
            : 1;

        // sharpness 0..100 -> amount 0..1.5; soften when downscaling to avoid ringing.
        let amount = (Number(s.sharpness) / 100) * 1.5;
        if (s.adaptive && scale < 1) amount *= 0.6;
        const sigma = s.adaptive ? Math.min(3, 0.6 * Math.max(1, scale)) : 0.8;

        const parts = [];
        if (amount > 0.001) {
            ensureFilter();
            blurNode.setAttribute('stdDeviation', sigma.toFixed(3));
            compositeNode.setAttribute('k2', (1 + amount).toFixed(4));
            compositeNode.setAttribute('k3', (-amount).toFixed(4));
            parts.push(`url(#${FILTER_ID})`);
        }
        if (s.contrast !== 100) parts.push(`contrast(${s.contrast}%)`);
        if (s.saturation !== 100) parts.push(`saturate(${s.saturation}%)`);
        if (s.brightness !== 100) parts.push(`brightness(${s.brightness}%)`);

        if (parts.length) video.style.setProperty('filter', parts.join(' '), 'important');
        else clear(video);

        Object.assign(info, { active: parts.length > 0, scale, sigma, amount });
    }

    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };

    const resizeObserver = new ResizeObserver(schedule);
    function attach(v) {
        if (v === video) return;
        if (video) {
            resizeObserver.unobserve(video);
            video.removeEventListener('resize', schedule);
            clear(video);
        }
        video = v;
        if (!video) return;
        resizeObserver.observe(video);
        video.addEventListener('resize', schedule); // fires when the source resolution changes
        schedule();
    }

    // Netflix swaps the <video> element between titles/episodes.
    new MutationObserver(() => {
        const v = document.querySelector('video');
        if (v !== video) attach(v);
    }).observe(document.documentElement, { childList: true, subtree: true });

    attach(document.querySelector('video'));
    state.listeners.add(schedule);

    // Ctrl+Alt+Shift+E: quick A/B toggle of the enhancer.
    document.addEventListener('keydown', (e) => {
        if (e.ctrlKey && e.altKey && e.shiftKey && e.code === 'KeyE') {
            e.preventDefault();
            chrome.storage.sync.set({ enhance: !state.settings.enhance });
        }
    }, true);
})();
