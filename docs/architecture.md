# Feasibility decision and distribution review

**AS3 Studio 1.0 RC**

16 December 2026 · local release candidate · public release on hold

## Compiler and runtime

Use [Apache Royale](https://apache.github.io/royale-docs/compiler) provisionally. Its [compiler](https://github.com/apache/royale-compiler) accepts AS3 and emits JS. The default configuration failed our dependency criterion. The npm SDK contains ten loose SWFs, and js.swc contains library.swf. Setup verifies the upstream tarball, extracts a narrow allowlist and removes the archive. The npm cache may retain the upstream package. The working compiler uses empty library paths and independently authored AS declarations. No Adobe SDK install, SWF compilation target, emulator or generated SWF is required. The build scans file names and signatures in the selected SDK, build tree and export. It does not prove the absence of every internally allocated compiler data structure or inspect every nested archive.

The compiler wraps timeline bodies as AS3 methods and adds typed child fields in a disposable Main.as. The browser receives Royale's Main.js verbatim inside an ESM factory. Compiler-only declarations, HTML scaffolding and Closure sources stay out of the export. A small original adapter supplies inheritance, constructor dispatch, stable method closures, event types and the display API. The compiler accepts closure, is, as, synthVector and CHECK_INDEX. Numeric vector literals use the internal __AS3__.vec declarations and a per-player runtime adapter. This relies on Royale's current emission conventions. Pin 0.9.12 and compare generated calls before upgrades. Replace the constrained source wrapper with parser-based transformations before supporting arbitrary classes. [as3-to-ts](https://github.com/as3web/as3-to-ts) is a porting alternative with a second language stage. [AwayFL AVM2](https://github.com/awayfl/avm2) is a VM route outside scope. Neither was benchmarked.

Canvas 2D and native DOM buttons establish the first renderer. The packed player now includes the shared Graphics, interaction and timeline implementation. One fixed-rate scheduler per player runs independent child playheads, caps work per paint at 12 ticks and avoids hidden-tab backlog. Separate evaluation from rendering before editor scrubbing. Compare [PixiJS](https://github.com/pixijs/pixijs) under real vector loads before adding a GPU dependency. WebGPU is optional. React and TypeScript are candidates for editor state, Monaco for code editing. Compare Electron's consistent Chromium engine and process control with Tauri's system webview and native boundary using preview termination, IME, pen input, latency and installer size. Neither shell has been selected.

[OpenFL](https://github.com/openfl/openfl) 9.5.2 was probed separately in Chrome. A fresh [MovieClip](https://www.openfl.org/learn/npm/api/classes/openfl.display.movieclip.html) after gotoAndPlay(25) returned frame 1, totalFrames 1, isPlaying false. That checks an empty clip only. It leaves timeline construction and lifecycle parity unresolved. Its packaged minified distribution included a roughly 284 KiB gzip build and a SWC. The npm probe used file-saver 1.3.8, howler 2.2.4 and pako 1.0.11. The first three packages including OpenFL declare MIT, pako declares MIT and Zlib. None are shipped here. Compare an equivalent populated station before making a renderer commitment.

## Orbit read-only review

The requested Desktop/Projects/orbit directory contained supporting projects and lacked a root Git checkout. The editor source inspected was ~/.codex/worktrees/orbit-integrate-dec13/orbit at 8923fe1cd53e0326fa2f5814638a20f59f555e17 with existing modifications. Nothing was copied or written there. Revalidate ownership and dependencies before reuse.

| Source | Assessment |
|---|---|
| apps/studio/src/Timeline.tsx, mockup-timeline-actions.ts | Revisit zoom, pointer and snapping algorithms. Shot timing, templates and Zustand coupling make direct reuse poor for one-based frame spans. |
| packages/code-export/runtime/keyframe-tracks.ts | Strongest candidate for pure curve evaluation, hold keys and easing. Adapt time units, registration, rotations and script precedence only after midpoint tests. |
| apps/studio/src/store.ts | Gesture snapshots and undo grouping are useful patterns. Scene and pose references require a separate history model. |
| apps/studio/src/exporter.ts, beat-analysis-client.ts | Study offline mixing and waveform analysis. Real-time Event/Start/Stop and gesture unlock need separate tests. |
| apps/studio/src/mockup-canvas-gestures.ts, packages/scene-schema, packages/scene-engine | Study transform math. Replace shot persistence and device rendering with stable placements, local assets and nested display state. |
| packages/code-export, tests/e2e/export-parity.spec.ts | Reuse parity methodology. Compiled AS3 lifecycle and npm module isolation need their own fixtures. |

## Distribution boundaries

- The build host uses Node, npm, Temurin 17 and a filtered Royale SDK. The local Apple Silicon fallback is Temurin 17.0.21.1+2. Java redistribution needs its own review of the included legal directory, GPLv2 with Classpath Exception where applicable, third-party notices and source obligations. No Java ships in the player.
- Royale 0.9.12 compiler, compiler-common, mxmlc and jsc carry [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) obligations. Keep applicable LICENSE, NOTICE, attributions and modification notices for distribution. The SDK-level and package-level notices differ. Resolve both before packaging. Review trademark use independently.
- Selected build inputs include Closure Compiler v20181210, Closure Library from the pinned archive, Guava 32.0.0-jre, failureaccess 1.0.2, Commons CLI 1.2, IO 2.11.0, Lang 2.6 and flex-tool-api 1.0.0 under the Apache family, args4j 2.0.28 under MIT, ANTLR 3.5.2 with BSD-style terms and lzma-sdk with unresolved exact provenance. Reconcile shaded dependencies, versions and notices before bundling. Some upstream license files are HTML pages. JAR hashes are in compiler.sha256. Audit transitive vulnerabilities separately from npm.
- Root dev tooling and transitive versions are locked in package-lock.json. esbuild and Istanbul use MIT, Playwright Core uses Apache 2.0 and Prettier uses MIT. Chrome is an external test prerequisite. No third-party runtime packages, embedded fonts, copied artwork or codecs are required for the station.
- The private runtime tarball contains first-party JS, declarations and manifest. The first-party runtime uses the [MIT license](../LICENSE). The exported project includes Royale-emitted method and reflection scaffolding. Verify rights in emitted templates and required notices before claiming royalty-free redistribution. Review the desktop installer, compiler tooling, npm package and sample site separately. This inventory is preliminary.

## Decision

Continue the feasibility phase. The interaction is demonstrated on one machine. Before editor investment, prove isolated termination, reference lifecycle order, strict unsupported semantics and a second-machine rebuild. The two-week investigation remains a planning window. Keep 4–6 weeks for a narrow editor experiment conditional on these checks. Budget against the PRD's 9–15 month risk case until the expanded backlog is sized. No commercial date is validated.
