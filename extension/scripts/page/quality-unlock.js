/**
 * FlixPlus quality unlock — runs in the page (MAIN) world at document_start,
 * before Netflix's player loads, so its hooks are what the player sees.
 *
 * Techniques (see README "How it works"):
 *  - display spoof: Screen reports at least the target resolution
 *  - MediaCapabilities: decodable configs are reported smooth + power-efficient
 *  - manifest request: codec profiles the browser can really decode are added
 *  - manifest response: streams above the resolution cap are dropped and,
 *    optionally, only the best remaining stream per track is kept
 *  - EME: hardware-secure Widevine is requested first, with fallback
 *
 * Settings come from localStorage (mirrored by the isolated-world bridge) so
 * they are available synchronously here.
 */
(() => {
    'use strict';
    const { DEFAULTS, STORAGE_KEY, MSG_PAGE, MSG_BRIDGE } = globalThis.FLIXPLUS;

    let settings = { ...DEFAULTS };
    try {
        Object.assign(settings, JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'));
    } catch { /* first run or blocked storage: defaults */ }

    const log = (...a) => console.debug('[FlixPlus]', ...a);
    const report = (type, data) => window.postMessage({ source: MSG_PAGE, type, data }, location.origin);

    const TARGET = { native: null, '1080': [1920, 1080], '4k': [3840, 2160] }[settings.resolution] ?? null;
    const capHeight = () => (settings.resolution === '4k' ? 2160 : settings.resolution === '1080' ? 1080 : Infinity);

    // ---------------------------------------------------------------- display
    if (TARGET) {
        const [w, h] = TARGET;
        for (const [prop, value] of Object.entries({ width: w, height: h, availWidth: w, availHeight: h })) {
            const desc = Object.getOwnPropertyDescriptor(Screen.prototype, prop);
            if (!desc?.get) continue;
            const realGet = desc.get;
            Object.defineProperty(Screen.prototype, prop, {
                ...desc,
                get() { return Math.max(realGet.call(this), value); },
            });
        }
    }

    // ------------------------------------------------------- decode support
    // Use the real isTypeSupported (never patched) so we only ask Netflix for
    // streams this browser can actually decode — lying here causes black video.
    const canPlay = (type) => {
        try { return window.MediaSource?.isTypeSupported(type) === true; } catch { return false; }
    };
    const CAN = {
        avcHigh: canPlay('video/mp4; codecs="avc1.640028"'),
        vp9:     canPlay('video/mp4; codecs="vp09.00.40.08"'),
        vp9p2:   canPlay('video/mp4; codecs="vp09.02.51.10"'),
        av1:     canPlay('video/mp4; codecs="av01.0.12M.10"'),
        hevc:    canPlay('video/mp4; codecs="hvc1.2.4.L153.B0"') || canPlay('video/mp4; codecs="hev1.2.4.L153.B0"'),
        heaac:   canPlay('audio/mp4; codecs="mp4a.40.5"'),
        ddp:     canPlay('audio/mp4; codecs="ec-3"'),
    };

    const levels = (fmt, list) => list.map((l) => fmt(l));
    const FHD = ['30', '31', '40', '41'];
    const UHD = ['50', '51'];

    function buildProfiles() {
        const uhd = settings.resolution === '4k';
        const lv = uhd ? [...FHD, ...UHD] : FHD;
        const p = [];
        if (CAN.avcHigh) {
            p.push(...levels((l) => `playready-h264mpl${l}-dash`, ['30', '31', '40']));
            p.push(...levels((l) => `playready-h264hpl${l}-dash`, ['30', '31', '40']));
        }
        if (CAN.vp9) p.push(...levels((l) => `vp9-profile0-L${l}-dash-cenc`, lv));
        if (CAN.vp9p2) p.push(...levels((l) => `vp9-profile2-L${l}-dash-cenc-prk`, lv));
        if (CAN.av1) p.push(...levels((l) => `av1-main-L${l}-dash-cbcs-prk`, lv));
        if (CAN.hevc) {
            p.push(...levels((l) => `hevc-main10-L${l}-dash-cenc`, lv));
            if (uhd) p.push(...levels((l) => `hevc-main10-L${l}-dash-cenc-prk`, UHD));
        }
        if (settings.surroundAudio) {
            if (CAN.heaac) p.push('heaac-2-dash', 'heaac-2hq-dash', 'heaac-5.1-dash');
            if (CAN.ddp) p.push('ddplus-2.0-dash', 'ddplus-5.1-dash', 'ddplus-5.1hq-dash', 'ddplus-atmos-dash');
        }
        return p;
    }

    // ------------------------------------------------------ media capabilities
    const mc = window.MediaCapabilities?.prototype;
    if (mc?.decodingInfo) {
        const realDecodingInfo = mc.decodingInfo;
        mc.decodingInfo = function (config) {
            return realDecodingInfo.call(this, config).then((r) => {
                // Only upgrade configs the browser really supports.
                if (r?.supported && config?.video) return Object.assign(r, { smooth: true, powerEfficient: true });
                return r;
            });
        };
    }

    // -------------------------------------------------------------------- EME
    if (settings.hardwareDrm && navigator.requestMediaKeySystemAccess) {
        const realRMKSA = navigator.requestMediaKeySystemAccess.bind(navigator);
        navigator.requestMediaKeySystemAccess = async function (keySystem, configs) {
            if (/widevine/i.test(keySystem) && Array.isArray(configs)) {
                const upgraded = configs.map((c) => ({
                    ...c,
                    videoCapabilities: (c.videoCapabilities || []).map((vc) =>
                        !vc.robustness || /^SW_/.test(vc.robustness) ? { ...vc, robustness: 'HW_SECURE_ALL' } : vc),
                }));
                try {
                    const access = await realRMKSA(keySystem, upgraded);
                    report('drm', { keySystem, robustness: 'HW_SECURE_ALL' });
                    return access;
                } catch { /* no hardware DRM here: fall through to the original request */ }
            }
            const access = await realRMKSA(keySystem, configs);
            report('drm', { keySystem, robustness: 'default' });
            return access;
        };
    }

    // --------------------------------------------- manifest request (outgoing)
    const patched = new WeakSet();
    function findManifestParams(obj, depth = 0) {
        if (!obj || typeof obj !== 'object' || depth > 4) return null;
        if (Array.isArray(obj.profiles) && ('viewableId' in obj || 'viewableIds' in obj)) return obj;
        for (const key of ['params', 'payload', 'data', 'body', 'request']) {
            const hit = findManifestParams(obj[key], depth + 1);
            if (hit) return hit;
        }
        return null;
    }

    const realStringify = JSON.stringify;
    JSON.stringify = function (value, ...rest) {
        if (settings.injectProfiles && value && typeof value === 'object') {
            try {
                const params = findManifestParams(value);
                if (params && !patched.has(params)) {
                    patched.add(params);
                    const before = params.profiles.length;
                    const have = new Set(params.profiles);
                    for (const p of buildProfiles()) if (!have.has(p)) params.profiles.push(p);
                    report('profiles', { added: params.profiles.length - before, total: params.profiles.length });
                    log(`manifest request: +${params.profiles.length - before} profiles`);
                }
            } catch (e) { log('profile injection skipped', e); }
        }
        return realStringify.call(this, value, ...rest);
    };

    // -------------------------------------------- manifest response (incoming)
    const bitrateOf = (s) => Number(s?.bitrate) || 0;
    const heightOf = (s) => Number(s?.res_h ?? s?.height) || 0;

    function filterStreams(manifest) {
        const cap = capHeight();
        let best = null;
        for (const track of manifest.video_tracks || []) {
            if (!Array.isArray(track.streams) || track.streams.length < 2) continue;
            const allowed = track.streams.filter((s) => heightOf(s) <= cap);
            let keep = allowed.length ? allowed : track.streams;
            if (settings.maxBitrate) keep = [keep.reduce((a, b) => (bitrateOf(b) > bitrateOf(a) ? b : a))];
            track.streams = keep;
            const top = keep.reduce((a, b) => (bitrateOf(b) > bitrateOf(a) ? b : a));
            if (!best || bitrateOf(top) > bitrateOf(best)) best = top;
        }
        if (settings.maxBitrate) {
            for (const track of manifest.audio_tracks || []) {
                if (Array.isArray(track.streams) && track.streams.length > 1) {
                    track.streams = [track.streams.reduce((a, b) => (bitrateOf(b) > bitrateOf(a) ? b : a))];
                }
            }
        }
        if (best) {
            report('stream', {
                width: Number(best.res_w ?? best.width) || null,
                height: heightOf(best) || null,
                kbps: bitrateOf(best) || null,
                profile: best.content_profile || null,
            });
        }
    }

    const realParse = JSON.parse;
    JSON.parse = function (...args) {
        const result = realParse.apply(this, args);
        if (result && typeof result === 'object' && (settings.maxBitrate || TARGET)) {
            const manifest = result.video_tracks ? result : result.result?.video_tracks ? result.result : null;
            if (manifest) {
                try { filterStreams(manifest); } catch (e) { log('stream filter skipped', e); }
            }
        }
        return result;
    };

    // ------------------------------------------------------- bridge + commands
    const KEYS = { 'netflix-stats': ['d', 68], 'stream-selector': ['s', 83] };
    window.addEventListener('message', (e) => {
        if (e.source !== window || e.data?.source !== MSG_BRIDGE) return;
        const { type, data } = e.data;
        if (type === 'settings' && data && typeof data === 'object') {
            // Profile/bitrate options apply to the next manifest; display/EME hooks need a reload.
            Object.assign(settings, data);
        } else if (type === 'command' && KEYS[data]) {
            const [key, keyCode] = KEYS[data];
            const ev = new KeyboardEvent('keydown', {
                key, code: `Key${key.toUpperCase()}`, ctrlKey: true, altKey: true, shiftKey: true, bubbles: true,
            });
            Object.defineProperty(ev, 'keyCode', { get: () => keyCode });
            Object.defineProperty(ev, 'which', { get: () => keyCode });
            (document.activeElement || document.body || document).dispatchEvent(ev);
        }
    });

    report('ready', { capabilities: CAN, resolution: settings.resolution });
    log('quality unlock active', CAN);
})();
