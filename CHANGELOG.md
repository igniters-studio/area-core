# Changelog

Every version of area-core, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/);
the versions follow [Semantic Versioning](https://semver.org/). The release workflow publishes the section of a
version as the notes of its GitHub release, and refuses a tag whose version has no section here.

## [Unreleased]

### Added

- **A GitHub release for each version**, with its section of this changelog as notes.

### Fixed

- **The version line of the README** (English and French) names the version of `package.json` and the pinned
  AREA version. `scripts/versions.ts` checks it, with the rest.

## [0.3.0] - 2026-12-04

### Added

- **`area-core catalog`** extracts the event catalog from an app's TypeScript and JavaScript, for apps that have
  none. It follows wrappers to the SDK calls (Firebase, Mixpanel, Amplitude, PostHog, Segment, or an in-house SDK
  with `--sink`), reads names and closed lists from the code, and lists what it cannot read, never guessing.
- **`catalog --check`** fails once the catalog no longer matches the code.
- **`scan --inventory`** reads where each event is sent from, and the events no code calls.
- The `area-audit` skill runs `catalog` when the app has no catalog.

## [0.2.0] - 2026-12-03

### Added

- **`area-core report`** renders the diagnostic as a self-contained HTML page, in English or French. It replaces
  the `report.md` the `area-audit` skill wrote.

### Changed

- **The plugin lives in `plugin/`**, apart from the package: Claude Code installs nothing for it, whatever the
  app's package manager. The skills run the app's own `area-core` when it has one, `npx` otherwise.
- **One version everywhere**: `scripts/versions.ts` checks the package, the plugin, the marketplace and every
  pinned command.

## [0.1.0] - 2026-12-03

### Added

- **The `area-core` command line**: naming checks, Minimum Viable Tracking, KPI verdicts by AREA's rules, and the
  closure of the legacy list.
- **The skills** `area-plan`, `area-audit` and `area-fix`.
- **A read-only MCP server** over the AREA registry.
- Published on npm as `@igniters/area-core`, with provenance.

[Unreleased]: https://github.com/igniters-studio/area-core/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/igniters-studio/area-core/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/igniters-studio/area-core/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/igniters-studio/area-core/releases/tag/v0.1.0
