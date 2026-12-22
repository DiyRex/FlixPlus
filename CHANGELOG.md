# Changelog

All notable changes to this project are documented here.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [2.0.1] - 2026-12-22
### Added
- The popup shows how many formats were added to Netflix's stream request.

### Changed
- The popup says when Netflix's stream list was found but could not be read.
- The README no longer promises 720p to 1080p in Chrome on macOS and Linux.

### Fixed
- The stream quality options had no effect in 2.0.0 because their script crashed on every page load.
- "Best offered" stayed on "Waiting for manifest" because Netflix had renamed the fields in its stream list.

## [2.0.0] - 2026-12-12
### Changed
- Rewrote the extension for MV3: the hooks now run in the page world, so they actually reach Netflix's player.
- New adaptive picture enhancer with presets, live sliders and an A/B toggle.
- Codec profiles are injected only when the browser really supports them. A resolution cap applies to the stream filter.
- The stats overlay now shows measured values instead of estimates.
- Removed the player-core replacement (its bundled file was empty) and the household-check bypass.
- Removed the security monitor and integrity checker, which ran in the isolated world and protected nothing.
- Permissions reduced to `storage` plus netflix.com.

[Unreleased]: https://github.com/DiyRex/FlixPlus/compare/v2.0.1...HEAD
[2.0.1]: https://github.com/DiyRex/FlixPlus/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/DiyRex/FlixPlus/compare/1.0.0...v2.0.0
