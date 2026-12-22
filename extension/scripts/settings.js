/**
 * FlixPlus shared settings. Loaded in the popup and the isolated content world.
 * The page (MAIN) world script keeps its own copy of the stream defaults and
 * message names (see page/quality-unlock.js); change both together.
 */
(() => {
    'use strict';
    if (globalThis.FLIXPLUS) return;

    // Enhancer presets: sharpness 0-100, colour values in percent (100 = unchanged).
    const PRESETS = Object.freeze({
        natural: { sharpness: 30, contrast: 102, saturation: 103, brightness: 100 },
        crisp:   { sharpness: 55, contrast: 104, saturation: 106, brightness: 100 },
        cinema:  { sharpness: 40, contrast: 108, saturation: 102, brightness: 98 },
        anime:   { sharpness: 75, contrast: 105, saturation: 112, brightness: 100 },
    });

    const DEFAULTS = Object.freeze({
        // Streaming quality (page world, applied on next page load)
        resolution: '1080',      // 'native' | '1080' | '4k'
        injectProfiles: true,    // add codec profiles the browser can really decode
        maxBitrate: true,        // keep only the best stream within the resolution cap
        hardwareDrm: true,       // ask for hardware-secure Widevine first, fall back if refused
        surroundAudio: true,     // HE-AAC 5.1 / Dolby Digital Plus when decodable

        // Picture enhancer (live)
        enhance: true,
        preset: 'crisp',         // a PRESETS key or 'custom'
        adaptive: true,          // scale sharpening radius with the upscale factor
        ...PRESETS.crisp,
    });

    globalThis.FLIXPLUS = Object.freeze({
        DEFAULTS,
        PRESETS,
        STORAGE_KEY: 'flixplus:settings',
        MSG_PAGE: 'flixplus:page',     // page world -> isolated world
        MSG_BRIDGE: 'flixplus:bridge', // isolated world -> page world
    });
})();
