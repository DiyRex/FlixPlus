# FlixPlus: Netflix Quality Enhancer

A Manifest V3 Chrome/Edge extension that does two things on Netflix:

1. **Gets the best stream your setup can play.** It asks Netflix for higher-resolution and better-codec streams, but only ones your browser can actually decode.
2. **Enhances the picture.** It applies scale-aware sharpening and colour grading to the video, with presets and live sliders.

## Features

### Picture enhancer (applies live, no reload)
- **Adaptive unsharp mask.** The sharpening radius follows the upscale factor, so a 1080p stream on a 4K screen is sharpened at the scale of its source pixels. This restores detail instead of amplifying upscaling blur.
- **Colour grading.** Contrast, saturation and brightness.
- **Presets:** Natural, Crisp, Cinema, Anime. Moving any slider switches to Custom.
- **A/B toggle:** `Ctrl+Alt+Shift+E` turns the enhancer on and off so you can compare.

### Stream quality (applies after a page reload)
- **Resolution target (Native / 1080p / 4K).** The screen reports at least the target resolution, so a small window or laptop display doesn't cap the stream.
- **Unlock codec profiles.** Adds AV1, VP9 (profile 0 and 2), HEVC Main10 and high-profile H.264 to the manifest request. It checks each codec with the browser's real `MediaSource.isTypeSupported` first, so Netflix is never offered a stream that would play black.
- **Lock highest bitrate.** Keeps only the best stream within the resolution target, for video and audio.
- **Prefer hardware DRM.** Requests Widevine `HW_SECURE_ALL` (L1) first and falls back to the normal request if it isn't available.
- **Surround audio.** HE-AAC 5.1 and Dolby Digital Plus / Atmos, only when the browser can decode them.

### Stats overlay (`Ctrl+Alt+Shift+F`)
Shows measured values only: source and display resolution, upscale factor, fps, dropped frames, the best stream Netflix offered (resolution, Mbps, profile), the DRM level, and the enhancer state.

## How it works

| Script | World | When | Role |
|---|---|---|---|
| `scripts/settings.js` | isolated + popup | `document_start` | Shared defaults and presets |
| `scripts/page/quality-unlock.js` | **MAIN** | `document_start` | Spoofs the display, patches MediaCapabilities and EME, hooks `JSON.stringify` (manifest request) and `JSON.parse` (manifest response) |
| `scripts/bridge.js` | isolated | `document_start` | Copies settings into `localStorage` so the page hook can read them synchronously, relays reports and popup commands |
| `scripts/enhancer.js` | isolated | `document_end` | SVG unsharp mask and CSS colour filters on the `<video>`, re-tuned on resize and when the source resolution changes |
| `scripts/status-overlay.js` | isolated | `document_end` | Stats overlay |

**Why not WebGL FSR or Anime4K upscaling?** Netflix video is DRM-protected, and browsers never hand protected frames to WebGL or WebGPU: shader upscalers such as FSR, Anime4K or SharpView only get black frames, so they leave Netflix untouched. FlixPlus filters through the browser compositor instead, which can process protected video.

**Why the page (MAIN) world?** The previous version ran its hooks in the extension's isolated world. Netflix's player never sees changes made there, so those hooks had no effect.

## What you can realistically get

| Setup | Expected ceiling |
|---|---|
| Edge on Windows, HEVC Video Extension, HDCP 2.2 display, Premium plan | 4K / HDR / Atmos |
| Chrome on Windows with hardware Widevine (L1) | 1080p, sometimes higher |
| Chrome or Firefox on macOS / Linux (Widevine L3) | Usually 720p to 1080p, depending on what Netflix licenses |

Spoofing can only remove limits that Netflix enforces in JavaScript. Netflix's DRM licence server and HDCP checks still decide the final resolution, and the enhancer then makes the best of whatever stream you get.

## Install

1. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
2. Click **Load unpacked** and select the `extension/` folder.
3. Reload any open Netflix tabs.

## Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+Alt+Shift+F` | FlixPlus stats overlay |
| `Ctrl+Alt+Shift+E` | Enhancer on/off (A/B compare) |
| `Ctrl+Alt+Shift+D` | Netflix's own playback info |
| `Ctrl+Alt+Shift+S` | Netflix's stream/bitrate menu |

## Troubleshooting

- **Buffering:** turn off *Lock highest bitrate*, which lets Netflix adapt to your bandwidth again.
- **Playback error or black screen after changing settings:** set the resolution target to *Native* and reload. If that fixes it, the higher target needs DRM or HDCP your system doesn't have.
- **Video looks over-sharpened or haloed:** use the *Natural* preset or lower *Sharpness*.
- **Overlay says "Hook not loaded":** reload the Netflix tab. This happens after you install or update the extension.

## References

Techniques were studied from these projects:
- [Pickle-Pixel/netflix-force-4k](https://github.com/Pickle-Pixel/netflix-force-4k): MAIN-world hooks and manifest profile injection
- [anthogoz/ForceNetflix4K](https://github.com/anthogoz/ForceNetflix4K): display and MediaCapabilities spoofing, isolated/MAIN bridge
- [yomieks/Netflix-Plus](https://github.com/yomieks/Netflix-Plus) (TGSAN): profile lists and max-bitrate filtering
- [skateddu/sharpview-fsr-video-upscaler](https://github.com/skateddu/sharpview-fsr-video-upscaler): FSR1 EASU/RCAS upscaling, and why it can't touch DRM video

## Notes

- This may violate Netflix's terms of use, so use it at your own risk. It is for personal use, and it is not affiliated with Netflix.
- Nothing is collected or sent anywhere. Settings live in `chrome.storage.sync`.

## Changelog

### v2.0.0
- Rewrote the extension for MV3: the hooks now run in the page world, so they actually reach Netflix's player.
- New adaptive picture enhancer with presets, live sliders and an A/B toggle.
- Codec profiles are injected only when the browser really supports them. A resolution cap applies to the stream filter.
- The stats overlay now shows measured values instead of estimates.
- Removed the player-core replacement (its bundled file was empty) and the household-check bypass.
- Removed the security monitor and integrity checker, which ran in the isolated world and protected nothing.
- Permissions reduced to `storage` plus netflix.com.
