# Studio performance review

## Startup

The starting revision was `965d0ca`. The initial scan covered 596 tracked files, including 229 JavaScript files. The largest assets were bundled multilingual fonts. These remain available to projects. The chooser only needs the smaller interface version of Inter, so the interface now uses a separate CSS family to avoid fetching both versions.

Lighthouse 13.9.0 ran against two local Studio servers with empty archives in Chrome 159. Each profile was run three times per revision, alternating revisions. These are cold loads of the chooser. The mobile profile simulates constrained hardware and networking. Both servers ran on the same Mac while other tests were active, so timing varied.

| Measure | Original | Updated |
| --- | ---: | ---: |
| Startup transfer | 1,542 KiB | 374 KiB |
| Desktop performance, median (range) | 100 (100–100) | 100 (98–100) |
| Mobile performance, median (range) | 70 (70–99) | 100 (94–100) |
| Desktop largest contentful paint, median | 0.5 s | 0.3 s |
| Mobile largest contentful paint, median | 4.8 s | 0.8 s |
| Accessibility, both profiles | 98 | 100 |
| Best practices, both profiles | 100 | 100 |
| SEO, both profiles | 91 | 100 |

The original mobile run also reached 99 in isolation. The most consistent improvement was the 76% reduction in bytes. The chooser now paints immediately without its opening fade. The server assembles the ordered stylesheets into the document and compresses eligible assets with gzip. Opening a format for the first time can add a local module request. The archive and compilation endpoints remain separate from static asset compression.

To repeat the audit, start Studio with an empty local archive. In another terminal set `STUDIO_URL` to its private launch link. Keep the reports private and stop that instance when finished. Both benchmark scripts now create their own server by default. Where historical commands specify `PORT` or `4174`, omit the port for an isolated run. For a running instance, pass its port and set `AS3_STUDIO_CAPABILITY` to its private launch fragment.

```sh
AS3_ARCHIVE_DIR="$(mktemp -d)" npm start
```

```sh
npx --yes lighthouse@13.9.0 "$STUDIO_URL" --chrome-flags=--headless --output-path=/tmp/studio-mobile.html
npx --yes lighthouse@13.9.0 "$STUDIO_URL" --chrome-flags=--headless --preset=desktop --output-path=/tmp/studio-desktop.html
node tools/benchmark.js
```

## Editing

The benchmark uses a fresh Chrome profile and a generated Northbound variant with 30 layers, 500 frames and 250 keys per layer. It checks all 15,500 cells including the ruler and verifies that all 31 playheads moved. It reports the median synchronous change handler time across 11 seeks. Browser painting, asynchronous decoding and audio are outside that measurement. Use the same machine and workload for comparisons.

Three alternating runs on the same machine during the browser test suite produced medians of 364.6, 377.0 and 360.6 ms on the original code and 22.3, 21.8 and 19.8 ms on the updated code. The median of those runs fell from 364.6 to 21.8 ms, about 94%. Lighter system load produced lower absolute times on both revisions. The benchmark uses Resource Timing, so its transfer totals can differ slightly from Lighthouse.

Frame navigation preserves cells, thumbnail observers and selection. Changes to actual timeline content still rebuild rows. On rebuild, each row tracks the last key for visibility and motion styling. The stage continues to use the full interpolated pose. A separate comparison across two scenes checked canvas output and timeline classes on frames 1, 3, 5, 6, 10 and 1 again.

## Code structure

| Source | Lines before | Lines after | Responsibilities moved |
| --- | ---: | ---: | --- |
| `apps/desktop/editor.js` | 16,493 | 14,794 | Script editing and publishing, media import, bitmap tracing, WebM encoding, sprite export and ZIP creation |
| `packages/runtime/index.js` | 5,121 | 4,140 | Binary I/O, animation and skeletal motion, audio cues |
| `apps/desktop/workspace.css` | 3,053 | 1,256 | Panels, commands, library and tool styles |
| `apps/desktop/binary-fla.js` | 1,454 | 1,214 | Legacy vector geometry |
| `apps/desktop/xfl-timeline.js` | 1,149 | 851 | XFL bitmap, sound and video handling |

## Rendering and playback

The second pass started at `5d69558`. The editor now delegates the inspector to sections for the selected tool, document and object types. A stage preview module owns the player, applies timeline seeks and disposes superseded mounts. The main editor file went from 14,794 to 13,593 lines. The runtime entry point went from 4,140 to 3,189 lines by moving graphics primitives, filters, native controls and recursive rendering into separate modules.

Ordinary playback and scrubbing reuse the stage canvas. Edits, resolution changes, nested in-place editing and previews that filter imported exposures rebuild the player. Onion skins use a separate player. The renderer indexes sibling masks once per pass, applies simple transforms directly and keeps the existing matrix path for pivots, rotation and shear. Held exposures and single-channel tracks skip full pose construction. Playback checks for frame listeners at dispatch time.

Run `node tools/benchmark-playback.js 4174` with Studio running. For a comparison, run that same script against each revision on its own port. The following local Chrome measurements are medians of three paired runs, in milliseconds per frame. Each run advanced 36 frames per project and excluded the first four from timing. The editor used the Play button and deterministic timer ticks. The standalone player used script-free steps. Each measurement includes drawing to a separate canvas and reading all pixels to force raster completion. The JSON field `submit` excludes that copy and readback. These timings exclude timer waits, audio, display synchronization and video encoding.

| Scene | Editor median | Editor p95 | Runtime median | Runtime p95 |
| --- | ---: | ---: | ---: | ---: |
| Station | 2.7 → 1.2 | 5.3 → 1.8 | 0.9 → 0.9 | 2.9 → 2.4 |
| Pose Lab | 3.7 → 1.7 | 5.8 → 2.3 | 1.6 → 1.5 | 3.0 → 2.2 |
| Air Time | 3.6 → 1.8 | 6.2 → 3.9 | 1.6 → 1.5 | 4.3 → 3.3 |
| 120 nested clocks | 9.3 → 3.5 | 12.3 → 6.1 | 2.0 → 1.7 | 5.1 → 4.1 |
| 1,200 held layers | 12.1 → 4.5 | 16.4 → 7.4 | 6.2 → 2.7 | 9.0 → 5.7 |

All 50 sampled SHA-256 hashes of the RGBA pixels matched between revisions in each run. A separate run with `--all-frames` matched all 360 frames across both modes and all five projects. The editor replaced its canvas zero times between measured ticks, down from 35. Small differences near 0.1 ms can fall within timing noise. The samples do not cover every scene or GPU. A separate follow-up Lighthouse run scored 100 for performance on both desktop and mobile with 381 KiB transferred.

## Editor and runtime module guide

The next refactor started at `379c6a9`. The editor entry point went from 13,593 to 7,485 lines. The runtime entry point went from 3,189 to 807 lines. Existing projects, commands and public runtime imports stay the same.

| Directory | Responsibility | Modules |
| --- | --- | --- |
| `apps/desktop` | Drawing, tracing and geometry | `bitmap-tools`, `combine-objects`, `paint-tools`, `fill-tools`, `eraser-tool`, `pen-tool`, `pull-tool`, `warp-tool` |
| `apps/desktop` | Text and stroke conversion, shared outline geometry | `text-outlines`, `stroke-tools`, `outline-geometry` |
| `apps/desktop` | Symbol placement, components, folders and transfer | `library`, `library-components`, `library-organizer`, `library-transfer` |
| `apps/desktop` | Fill, stroke and shape tween handles | `gradient-tool`, `width-tool`, `shape-hints` |
| `apps/desktop` | Motion and timeline edits | `motion-curves`, `motion-presets`, `motion-path`, `frame-ranges`, `scene-order` |
| `apps/desktop` | Preset storage, previews and appearance controls | `preset-library`, `motion-templates`, `filter-controls`, `color-effects` |
| `apps/desktop` | Audio import, cue placement, envelopes, audition and video markers | `sound-editor`, `sound-tracks`, `sound-envelope`, `sound-audition`, `video-editor` |
| `apps/desktop` | XFL archives, shared XML helpers, nested vectors and export | `xfl-archive`, `xfl-common`, `xfl-vectors`, `xfl-write` |
| `apps/desktop` | XFL import, vector shapes, layer masks and bounds | `xfl-timeline`, `xfl-shapes`, `xfl-layers` |
| `apps/desktop` | Binary FLA matching, symbol assembly and media recovery | `binary-companion`, `binary-symbols`, `binary-media` |
| `packages/runtime` | Bone solving, key sampling, motion paths, shape blending and skinning | `motion`, `keyframes`, `tween-guides`, `shape-tween`, `skin-mesh` |
| `packages/runtime` | Player audio, frame events, texture loading and input | `player-audio`, `player-clock`, `player-images`, `player-input` |
| `packages/runtime` | Scene navigation and frame updates, list controls and rectangle geometry | `clip-timeline`, `list-controls`, `rectangle` |
| `packages/runtime` | Display hierarchy, hit testing, vector artwork and text | `display-list`, `artwork`, `text` |
| `packages/runtime` | ActionScript bindings, event delivery, timers and errors | `bindings`, `events`, `errors` |
| `packages/runtime` | URL loading, audio playback and device simulation | `network`, `sound`, `devices` |

Editor tools read the active document and selection through the editor session. A tool callback can run after the user has switched projects or navigated into a different symbol. Keep those reads inside the callback. The runtime entry point owns player creation and teardown and re-exports the public classes. Add new runtime dependencies to the runtime package manifest and both local server allowlists.

The full-frame comparison against `379c6a9` matched all 360 RGBA hashes. In a local cold-load check Lighthouse performance scored 100 on desktop and mobile. The extra module requests increased chooser transfer from 381 to 405 KiB. Large structural edits still rebuild the timeline grid. At that revision the editor entry point still handled project state, timeline UI, stage interaction and rigging.

## Timeline, rigging and stage interactions

Starting from `6f762a4`, the editor entry point went from 7,485 to 4,096 lines. It wires the tools to the active project and keeps the library, history, publishing and transport commands. These modules live in `apps/desktop`.

| Task | Modules |
| --- | --- |
| Draw timeline rows, ruler, thumbnails and playhead | `timeline-grid`, `timeline-ruler`, `timeline-playhead` |
| Select, move and edit keyframes, layers and folders | `timeline-keys`, `timeline-layers`, `layer-tree` |
| Resolve armature poses and edit bones, limits and joints | `armatures`, `bone-tool` |
| Handle stage selection, drawing gestures and transforms | `stage-selection`, `stage-pointer`, `pencil-tool`, `transform-handles` |
| Manage stage zoom, guides and snapping | `stage-guides` |

The chooser fetches Station and Form from `/starter-projects`. Ink loads from `/ink` when selected. Clients that need all three projects can still use `/examples`. The local server prefers Brotli for supported public assets and retains gzip and plain responses. Private project data stays outside this compression path.

A paired local Lighthouse check in Chrome 159 used the same empty archive and viewport profiles. Desktop transfer fell from 415,197 to 358,684 bytes (405 to 350 KiB, a 13.6% reduction). The initial examples request fell from 50,247 to 1,720 bytes. Desktop and mobile performance both scored 100 before and after the change. Opening Ink incurs a separate local request. These measurements describe the chooser, and timing varies by machine.

For visual verification, `node tools/benchmark-playback.js 4174 --all-frames` matched all 360 RGBA hashes against the baseline across the five test projects in editor and standalone playback.

## Project chooser and editor setup

Starting from `ade43ba`, the editor entry point went from 4,096 to 1,864 lines. The browser now starts with `project-chooser.js`. Opening a project imports `editor.js` on demand. The editor still exports `renderJob` for headless rendering. The chooser keeps help, the gallery, draft restore, examples and file selection available before the editor loads.

| Responsibility | Modules under `apps/desktop` |
| --- | --- |
| Project selection, opening, saving and draft recovery | `project-chooser`, `project-open`, `project-save` |
| Active document, timeline binding, snapshots, undo and redo | `project-state`, `project-history` |
| Library organization, placement, symbol navigation and search | `library`, `find-replace` |
| Video import, relinking and export jobs | `video-import`, `publishing` |
| Playback, audio synchronization, loop controls and markers | `transport`, `frame-markers` |

### Local measurements

| Measure | Before | After |
| --- | ---: | ---: |
| Cold chooser transfer | 350 KiB | 107 KiB |
| Chooser network requests | 67 | 11 |
| Desktop and mobile Lighthouse performance | 100 | 100 |
| First Station open to canvas, median | 28 ms | 50 ms |

Lighthouse measured 358,684 and 110,077 transferred bytes in local Chrome 159 with an empty archive. The 69% reduction applies to the chooser. The first project open now pays for deferred editor modules. The timing is the median of five browser contexts per revision, alternating the order of revisions at 1366 × 860, measured from clicking Station until the stage canvas appeared on an animation frame. It excludes display presentation. Median navigation to page load fell from 71 to 60 ms in the same runs. Lighthouse desktop largest contentful paint stayed at 0.3 s. The mobile estimate went from 0.8 to 1.2 s in the two audits. These single-run estimates vary with machine load. Repeat `node tools/benchmark.js 4174` for this timing. Its browser transfer count can differ slightly from Lighthouse.

The chooser screenshots matched byte for byte at that viewport. All 360 RGBA frame hashes matched the baseline across five projects in the editor and standalone player. These checks cover the sampled projects and local Chrome configuration.

### Editor, inspector and binary FLA module boundaries

Compared with `14564c1`, `editor.js` went from 1,864 to 621 lines, `inspector.js` from 1,360 to 114 and `binary-fla.js` from 1,214 to 821. The entry points still connect the shared session, dispatch inspector updates and coordinate recovery respectively.

| Responsibility | Modules under `apps/desktop` |
| --- | --- |
| Keyboard, frame and stage commands, context menus and symbol conversion | `editor-commands`, `context-menus`, `symbol-conversion` |
| Stage overlays, motion guides and drawing | `stage-handles`, `motion-guides`, `primitive-editor`, `merge-drawing` |
| Shared fields, frame picker and swatch editing | `property-fields`, `swatches` |
| Document and layer, rig, appearance and instance controls | `inspector-document`, `inspector-rig`, `inspector-appearance`, `inspector-instance` |
| Compound file streams, metadata and timeline records | `binary-container`, `binary-records` |

The browser suite checks that all 15 modules stay off the initial chooser request list. Local Lighthouse reported 110,077 bytes across 11 requests and a performance score of 100 on desktop and mobile. In five alternating runs per revision, median Station click to canvas was 53 ms before and 54 ms after. The chooser screenshot and all 360 playback pixel hashes matched the previous revision.

### Sound, display list and XFL playback pass

Compared with `f3db1a6`, `sound-editor.js` went from 891 to 377 lines, `display-list.js` from 858 to 498 and `xfl-timeline.js` from 851 to 422.

The editor records which timeline rows have cells as they enter or leave the viewport. Playback updates those rows directly. Each script-free preview builds a parent-first list of independently advancing clips once and reuses it for seeks. Standalone playback still snapshots the display tree on each tick so scripts can change it. The renderer skips redundant alpha and circle fill-style writes while retaining the same vector paths and backing resolution.

The table shows local Chrome frame times in milliseconds, including canvas readback. Each entry is the median of five run medians from `node tools/benchmark-playback.js PORT --all-frames`, alternating which revision ran first.

| Project | Editor before | Editor after | Runtime before | Runtime after |
| --- | ---: | ---: | ---: | ---: |
| Station | 1.4 | 1.4 | 0.9 | 0.9 |
| Posing | 2.1 | 2.0 | 1.8 | 1.7 |
| Air Time | 2.2 | 1.8 | 1.8 | 1.7 |
| Crowd | 4.3 | 3.7 | 2.0 | 1.7 |
| Exposures | 5.2 | 4.8 | 2.8 | 2.2 |

All 360 pixel hashes matched in each pair of runs. Neither player replaced its canvas during the measured frames. Results depend on browser and machine load, especially differences near the timer resolution of 0.1 ms. The chooser still transferred 107 KiB and scored 100 for performance in local desktop and mobile Lighthouse audits.

### Binary FLA and player refactor

Compared with `d1b25d9`, `binary-fla.js` went from 821 to 236 lines and `packages/runtime/index.js` from 808 to 360. The entry points still export the same recovery and playback APIs.

Each renderer caches up to 256 rotation matrices. It checks the full angle before reuse and applies each placement's scale and translation separately. Pivots and shears still use the full placement matrix. The browser suite compares the submitted transforms with that matrix for fractional rotations, cache collisions and negative scales. Stream playback now finds both cue boundaries with one binary search over integer frame keys.

Local Chrome timings below are the median of five run medians per revision in milliseconds, including readback. The runs alternated revision order using `node tools/benchmark-playback.js PORT --all-frames`. All 1,800 paired pixel comparisons matched.

| Project | Editor before | Editor after | Runtime before | Runtime after |
| --- | ---: | ---: | ---: | ---: |
| Station | 2.1 | 1.9 | 1.4 | 1.3 |
| Posing | 2.8 | 2.9 | 2.5 | 2.6 |
| Air Time | 2.6 | 2.7 | 2.4 | 2.4 |
| Crowd | 5.0 | 5.1 | 2.7 | 2.5 |
| Exposures | 6.1 | 6.0 | 3.6 | 3.6 |

Results varied with machine load. Several differences are within one 0.1 ms timer increment. A separate 800 × 600 test rotated 1,200 rectangles together in 15-degree steps at 24 fps. Across five runs of 48 steps per revision, median submission time went from 1.5 to 1.3 ms and median time including readback went from 4.8 to 4.5 ms. The 24 distinct frame hashes matched. Local Lighthouse performance was 100 on both desktop and mobile with 107 KiB transferred on the chooser.

### Brush playback, motion presets and XFL

Compared with `5ede5e1`, `motion-presets.js` went from 772 to 251 lines, `paint-tools.js` from 766 to 349 and `xfl.js` from 720 to 215. XFL export loads the writer directly. ZIP and folder imports skip the binary FLA recovery code. Preset previews reuse sampled transforms and calculate duration from the current document frame rate.

The renderer reuses vector paths for masks and outlines. For paint, a weak map holds an internal path and a snapshot of coordinates and polygon lengths. This trades memory for fewer path construction calls. The snapshot detects edits to existing arrays. Public `paintPath` calls still return fresh paths. The brush tool reuses a 24-point circle and computes the tip rotation once per sample.

Run `node tools/benchmark-playback.js PORT --paint --all-frames` against each revision using the updated benchmark script. The additional project animates 32 instances of a stroke made of 100 polygons with 24 vertices each. The table shows median frame time including readback, in milliseconds. Each figure is the median of five local Chrome run medians, alternating revision order.

| Project | Editor before | Editor after | Runtime before | Runtime after |
| --- | ---: | ---: | ---: | ---: |
| Station | 1.5 | 1.3 | 0.9 | 0.9 |
| Posing | 1.9 | 2.0 | 1.7 | 1.7 |
| Air Time | 1.8 | 1.8 | 1.6 | 1.5 |
| Crowd | 3.4 | 3.6 | 1.8 | 1.7 |
| Exposures | 4.2 | 4.2 | 2.4 | 2.7 |
| Paint | 6.9 | 2.6 | 6.4 | 2.1 |

All 2,160 paired pixel hashes matched. On Paint, median submission time fell from 4.5 to 0.7 ms in the editor and from 4.0 to 0.2 ms in the runtime. The other projects had mixed results. Timings vary with browser and host load.

## Motion playback, library and bitmap tools

Compared with `c04fe4f`, `motion.js` went from 671 to 297 lines, `library.js` from 652 to 260 and `bitmap-tools.js` from 648 to 275. The library checks each shared symbol subtree once per listing. The runtime finds the current key span by binary search and shares the easing result across properties with the same curve and span. Independent channels still use their own keys. The shape interpolator walks sorted hints once, and each bone solve indexes siblings by name.

Use the updated harness on both revisions with `node tools/benchmark-playback.js PORT --all-frames --paint --motion`. Motion animates 240 instances with cubic easing on position and scale. Each cell gives the median of ten local Chrome run medians in milliseconds, including canvas readback. The revision order alternated between runs.

| Project | Editor before | Editor after | Runtime before | Runtime after |
| --- | ---: | ---: | ---: | ---: |
| Station | 1.25 | 1.35 | 0.90 | 0.90 |
| Posing | 1.90 | 2.10 | 1.75 | 1.70 |
| Air Time | 1.80 | 1.90 | 1.60 | 1.70 |
| Crowd | 3.50 | 3.85 | 1.60 | 1.80 |
| Exposures | 4.10 | 4.55 | 2.40 | 2.45 |
| Paint | 3.10 | 3.40 | 2.15 | 2.60 |
| Motion | 5.00 | 4.40 | 2.00 | 1.60 |

All 5,040 paired frame hashes matched across both players. Motion submission times fell from 3.65 to 3.05 ms in the editor and 0.90 to 0.50 ms in the runtime. Motion p95 fell from 6.90 to 6.15 ms in the editor and from 3.95 to 3.65 ms in the runtime. Gains were specific to the tween-heavy workload. Crowd, Exposures and Paint measured slower in both players. Local Lighthouse performance was 100 on desktop and mobile for the chooser at 107 KiB transferred.

## Shared paths and editor pose evaluation

The editor now solves a rig once for both the joint overlay and selection bounds. Without a rig it samples just the selected layer for those overlays. Each redraw gets a fresh path cache. Instances of a brush stroke share one coordinate check per redraw, and repeated circle and rectangle fills share geometry while keeping individual transforms and colors. Outlined primitives still build the current canvas path for stroking.

Run `node tools/benchmark-playback.js PORT --all-frames --paint --motion` against all three versions with the same harness. This local Chrome comparison used all six possible revision orders. Each number is the median of six run medians in milliseconds including readback. Compare within this table because machine load varies between sessions.

| Scene | Editor c04fe4f | Editor 858ccef | Editor updated | Runtime c04fe4f | Runtime 858ccef | Runtime updated |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Station | 1.45 | 1.60 | 1.50 | 0.90 | 0.95 | 0.85 |
| Posing | 2.05 | 2.15 | 2.00 | 1.80 | 1.85 | 1.70 |
| Air Time | 1.95 | 2.10 | 1.95 | 1.65 | 1.70 | 1.85 |
| Crowd | 4.25 | 4.05 | 3.65 | 2.05 | 1.90 | 1.80 |
| Exposures | 5.45 | 5.65 | 3.05 | 3.05 | 2.90 | 2.80 |
| Paint | 3.45 | 3.50 | 3.15 | 2.70 | 3.20 | 2.35 |
| Motion | 5.90 | 5.15 | 4.45 | 2.30 | 1.80 | 1.80 |

The earlier slowdowns varied on retest. All three target projects finished faster than both baselines in both players, including at p95. Compared with `858ccef`, editor submission time fell from 2.50 to 2.10 ms for Crowd, 3.00 to 1.10 ms for Exposures and 0.85 to 0.55 ms for Paint. Paint runtime submission fell from 0.30 to 0.10 ms. Air Time runtime submission held at 0.20 ms while its median including readback rose by 0.15 ms.

All 3,024 updated frame hashes matched both baselines. No canvas was replaced. The shared-path browser test also compared both copies to direct drawing before and after in-place edits at 1×, 1.25× and 2×. The chooser transferred 107 KiB and scored 100 desktop and 99 mobile in a local Lighthouse run.

## Air Time playback

Run `node tools/benchmark-playback.js PORT --all-frames --paint --motion --full-airtime` for a complete Air Time loop and 36 frames of each other scene. Omit `--full-airtime` for the original 36-frame window. Both modes omit the first four timings and include those frames in the pixel comparison.

Air Time has 51 square-corner background rectangles. Unoutlined square corners now use direct canvas fills. Rounded corners and outlines retain their paths. The runtime also skips unused 3D and shear properties in ordinary poses. Its cubic solver reuses the last time-axis solution when the sample time and all four horizontal coordinates match. Each channel still evaluates its own vertical handles. Editing a time handle invalidates the match.

The local comparison ran each revision in its own Chrome tab, rotating through all six revision orders and alternating tabs after each frame readback to limit the effect of changing host load. This used a temporary synchronization wrapper around the benchmark. The table gives the median of six run medians in ms, including readback. Compare within rows because the earlier tables used separate Chrome processes.

| Scene | Editor 858ccef | Editor fbdd41b | Editor updated | Runtime 858ccef | Runtime fbdd41b | Runtime updated |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Air Time, 36 frames | 4.75 | 4.40 | 4.40 | 3.45 | 3.50 | 3.45 |
| Air Time, 90 frames | 3.55 | 3.60 | 3.35 | 2.20 | 2.20 | 2.15 |
| Station | 2.10 | 2.00 | 1.95 | 1.30 | 1.30 | 1.25 |
| Posing | 3.50 | 3.65 | 3.60 | 3.00 | 3.00 | 3.10 |
| Crowd | 5.05 | 4.90 | 4.70 | 2.60 | 2.50 | 2.50 |
| Exposures | 7.45 | 4.70 | 4.85 | 3.75 | 3.70 | 3.70 |
| Paint | 5.05 | 4.65 | 4.55 | 3.90 | 3.55 | 3.55 |
| Motion | 7.00 | 5.80 | 5.60 | 2.90 | 2.90 | 2.65 |

Compared with `fbdd41b`, full-loop Air Time p95 went from 4.90 to 4.60 ms in the editor and from 3.40 to 3.25 ms in the runtime. In the shorter run, p95 increased from 6.35 to 6.70 ms and 4.80 to 5.15 ms respectively. The runtime median difference of 0.05 ms is small relative to run variability. Posing runtime and Exposures editor medians also rose slightly.

All 4,104 updated frame hashes across both measurements matched both baselines. No canvases were replaced. Local Lighthouse performance scored 100 on desktop and mobile at 107 KiB transferred.

## Posing and held exposures

The skin solver now computes the direction of each bone once per mesh. Each player shares a single bitmap for limbs using the same vector texture. Vertex positions, manual bindings and the 49 cross sections remain independent for each limb. All 18,816 vertex positions matched the previous build across the 48 frames of Posing.

The editor keeps the canvas when a flat, script-free exposure sheet has the same visible drawings after a seek. The playhead, overlay and player clock still advance. Keyed layers, motion tracks, rigs, nested timelines, video and interactive controls retain normal rendering. Editing remounts the preview. The standalone player continues to redraw every frame.

Use `node tools/benchmark-playback.js PORT --all-frames --paint --motion --full-loops` to measure an entire root timeline per project, including the wrap. For the earlier timing window replace `--full-loops` with `--full-airtime`. The comparison used the same three-tab synchronization method as Air Time, alternating frame readbacks in all six revision orders. Each value is the median of six local Chrome run medians in milliseconds including readback.

| Project | Editor fbdd41b | Editor 1b30111 | Editor updated | Runtime fbdd41b | Runtime 1b30111 | Runtime updated |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Posing, 48 frames | 2.50 | 2.45 | 2.40 | 1.90 | 1.90 | 1.80 |
| Exposures, 48 frames | 3.25 | 3.15 | 1.70 | 2.70 | 2.70 | 2.70 |
| Posing, 36 frames | 2.20 | 2.20 | 2.20 | 1.60 | 1.60 | 1.50 |
| Exposures, 36 frames | 3.10 | 3.35 | 1.50 | 2.35 | 2.30 | 2.25 |
| Air Time, 90 frames | 2.10 | 2.10 | 2.10 | 1.65 | 1.65 | 1.65 |
| Station, 36 frames | 1.50 | 1.50 | 1.60 | 0.80 | 0.85 | 0.80 |
| Crowd, 36 frames | 2.70 | 2.60 | 2.60 | 1.70 | 1.60 | 1.60 |
| Paint, 36 frames | 3.95 | 4.00 | 3.95 | 2.35 | 2.30 | 2.30 |
| Motion, 36 frames | 2.75 | 2.70 | 2.75 | 1.80 | 1.70 | 1.75 |

Compared with `1b30111`, full-loop Posing p95 fell from 3.85 to 3.55 ms in the editor and from 2.60 to 2.50 ms in the runtime. Exposures p95 fell from 4.15 to 3.80 ms and from 4.40 to 3.70 ms respectively. Posing's earlier slowdown did not reproduce consistently between the two baselines. Small variations such as the 0.10 ms Station editor increase and 0.05 ms Motion increases are sensitive to host load.

All 4,824 frame hashes from the paired comparisons matched both baselines. A separate full-loop check against `1b30111` matched all 1,718 frames across the seven projects and two players. No canvas was replaced. Local Lighthouse performance scored 100 on desktop and mobile with 107 KiB transferred.

## Station controls and Motion playback

The editor indexes each mounted row's cells once for editing and playhead updates. Unmounting a virtual row releases its index. The runtime interpolates ordinary channels directly when they share an easing curve. Independent curves, split channels and directed rotation still resolve each channel separately. Hidden timeline buttons keep updating keyboard, accessibility and disabled state while deferring layout until they reappear.

Use `node tools/benchmark-playback.js PORT --all-frames --paint --motion --full-airtime` for the original window or replace `--full-airtime` with `--full-loops` for whole timelines. The local comparison alternated frame readbacks in three Chrome tabs with the same temporary synchronization wrapper used for Air Time. Each number is the median of six run medians in milliseconds including readback, covering all six revision orders.

| Project | Editor 1b30111 | Editor 15cb00e | Editor updated | Runtime 1b30111 | Runtime 15cb00e | Runtime updated |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Station, 288 frames | 1.65 | 1.65 | 1.50 | 0.90 | 0.90 | 0.90 |
| Motion, 49 frames | 3.85 | 3.80 | 3.55 | 2.20 | 2.20 | 2.00 |
| Station, 36 frames | 1.85 | 1.75 | 1.70 | 1.10 | 1.05 | 1.05 |
| Motion, 36 frames | 3.55 | 3.65 | 3.25 | 2.10 | 2.10 | 2.05 |
| Posing, 36 frames | 2.90 | 2.80 | 2.75 | 2.10 | 2.05 | 2.15 |
| Air Time, 90 frames | 2.75 | 2.60 | 2.50 | 2.00 | 2.00 | 2.10 |
| Crowd, 36 frames | 3.50 | 3.40 | 3.50 | 2.40 | 2.30 | 2.25 |
| Exposures, 36 frames | 3.90 | 2.10 | 1.95 | 3.45 | 3.40 | 3.25 |
| Paint, 36 frames | 4.45 | 4.10 | 4.30 | 3.50 | 3.50 | 3.70 |

Station's earlier median slowdown did not repeat between the baselines. Compared with `15cb00e`, full-loop editor p95 fell from 2.05 to 2.00 ms on Station and 4.40 to 3.90 ms on Motion. Runtime p95 held at 1.15 ms on Station and rose from 2.60 to 2.65 ms on Motion. In the shorter window Motion runtime p95 rose from 3.40 to 4.45 ms. Other scenes showed mixed timing changes of up to 0.20 ms in their medians. Host load and readback timing vary between runs.

All 7,716 candidate frame hashes matched both baselines, with no canvas replacements. A separate 288-frame comparison checked the two HTML buttons for visibility, keyboard order, disabled state and visible styles. All matched. Local Lighthouse performance scored 100 on desktop and mobile at 107 KiB transferred.

## Short-run playback and frame submission

Playback now reads ordinary transform keys without copying editor metadata, converts frame numbers only as needed during lookup and reuses the frame-event list between ticks. Nested ticks still take independent snapshots. The renderer reuses unchanged circle and rounded rectangle paths and checks for rigs while scanning masks. Changed coordinates and corner radii take effect on redraw.

Use `node tools/benchmark-playback.js PORT --all-frames --paint --motion --full-airtime`. The first four frames warm up each player. The short window has 32 timed frames, so its p95 is the second slowest frame. Air Time has 86 timed frames. `submitP95` stops before the forced canvas copy and pixel readback. The existing `p95` includes both. Pixel hashing is outside both timers.

The local Chrome comparison used a temporary wrapper to alternate the tabs one frame at a time. Twelve runs covered all six orders of `15cb00e`, `cc7e537` and the updated build twice. Twelve more runs alternated just `cc7e537` and the update. The table compares `cc7e537` → updated in milliseconds over all 24 runs. Each column uses the median of the per-run results except the last column, which takes p95 over all timed frames together.

| Project and player | Median including readback | Submission p95 | P95 including readback | Pooled p95 including readback |
| --- | ---: | ---: | ---: | ---: |
| Station editor | 1.40 → 1.40 | 0.50 → 0.50 | 2.10 → 2.15 | 2.30 → 2.40 |
| Station runtime | 0.80 → 0.80 | 0.20 → 0.10 | 1.40 → 1.25 | 1.40 → 1.30 |
| Posing editor | 2.10 → 2.10 | 0.50 → 0.50 | 3.45 → 3.45 | 3.60 → 3.50 |
| Posing runtime | 1.70 → 1.60 | 0.30 → 0.30 | 2.20 → 2.05 | 2.40 → 2.40 |
| Air Time editor | 2.10 → 2.10 | 0.50 → 0.50 | 2.95 → 3.15 | 3.20 → 3.40 |
| Air Time runtime | 1.60 → 1.60 | 0.20 → 0.20 | 2.65 → 2.40 | 2.80 → 2.70 |
| Crowd editor | 2.55 → 2.60 | 1.75 → 1.75 | 4.05 → 4.30 | 4.70 → 4.60 |
| Crowd runtime | 1.80 → 1.75 | 0.60 → 0.60 | 2.50 → 2.40 | 2.60 → 2.70 |
| Exposures editor | 1.50 → 1.50 | 1.40 → 1.40 | 4.20 → 4.00 | 4.30 → 4.20 |
| Exposures runtime | 2.40 → 2.40 | 0.95 → 0.90 | 3.20 → 3.05 | 3.80 → 4.40 |
| Paint editor | 4.00 → 3.95 | 0.70 → 0.70 | 5.55 → 5.60 | 5.80 → 5.70 |
| Paint runtime | 2.55 → 2.55 | 0.20 → 0.20 | 3.60 → 3.60 | 4.50 → 4.50 |
| Motion editor | 2.50 → 2.40 | 2.75 → 2.60 | 4.20 → 4.00 | 4.40 → 4.50 |
| Motion runtime | 1.60 → 1.40 | 0.60 → 0.40 | 2.45 → 2.10 | 2.50 → 2.20 |

Motion runtime p95 varied with the setup. In the three-tab runs it moved from 1.90 to 2.10 ms, compared with 2.20 ms on `15cb00e`. In the two-tab runs it fell from 2.60 to 2.05 ms. Submission p95 improved in both comparisons. The earlier 4.45 ms result did not repeat as a typical short-run p95.

With readback included, editor p95 rose for Station, Air Time, Crowd and Paint. They were slower in 11, 10, 13 and 12 of 24 paired runs respectively. No editor submission p95 increased across the combined runs. The pooled results also show occasional slower frames, most notably in Exposures runtime. These measurements do not establish a consistent improvement in every scene.

All 14,688 short-window hashes matched the previous build. A separate full-loop comparison matched another 1,718 frames. Neither player replaced its canvas. The shared artwork checks matched immediate drawing at 1×, 1.25× and 2× after geometry and color edits. Local Lighthouse performance scored 100 on desktop and mobile with 107 KiB transferred.

## Editor playback, joint controls and tall timelines

The editor now reuses joint paths and handles in paint order, refreshes their event handlers and avoids redundant writes to selection labels and empty overlays. Timelines with at least 64 layers start mounting cells near the viewport above 8,192 cells. Shorter timelines retain the 40,000-cell threshold. All layer headers remain available. Scrolling back to a row restores the current playhead and frame selection.

Isolated preview copies keep a private geometry cache across redraws. Imported previews sharing source artwork and ordinary runtime players still check for in-place geometry edits. Animation transforms, fills and opacity are applied on each draw. The player skips the bone solver on timeline updates for lists without current or former rigs or synchronized children.

The comparison used the same short windows and alternating Chrome wrapper as above, with two batches of 12 paired runs against `926c9d7`. Tab order reversed each run. Each entry shows the baseline → update in milliseconds. The first three columns take the median of each build's 24 per-run results. The last column takes p95 over all timed frames for that build. Host load varied substantially between batches, so compare builds within this experiment.

| Project and player | Median including readback | Submission p95 | P95 including readback | Pooled p95 including readback |
| --- | ---: | ---: | ---: | ---: |
| Station editor | 2.30 → 2.15 | 0.90 → 0.80 | 3.80 → 4.00 | 6.30 → 5.90 |
| Station runtime | 1.65 → 1.60 | 0.20 → 0.20 | 3.40 → 3.15 | 4.70 → 4.40 |
| Posing editor | 3.45 → 3.50 | 0.90 → 0.80 | 4.90 → 4.60 | 8.40 → 8.30 |
| Posing runtime | 2.75 → 2.95 | 0.50 → 0.50 | 5.40 → 5.00 | 7.20 → 7.00 |
| Air Time editor | 3.55 → 3.70 | 0.85 → 0.75 | 5.80 → 6.40 | 9.80 → 10.10 |
| Air Time runtime | 2.75 → 2.65 | 0.35 → 0.35 | 5.50 → 5.05 | 9.70 → 9.00 |
| Crowd editor | 4.15 → 3.20 | 2.90 → 1.20 | 6.45 → 5.40 | 9.30 → 8.90 |
| Crowd runtime | 2.70 → 2.50 | 0.95 → 0.80 | 4.35 → 3.75 | 7.70 → 7.70 |
| Exposures editor | 2.75 → 2.05 | 1.95 → 1.55 | 5.80 → 4.95 | 7.30 → 6.40 |
| Exposures runtime | 4.25 → 4.25 | 1.75 → 1.85 | 5.85 → 6.45 | 9.30 → 8.80 |
| Paint editor | 5.40 → 5.30 | 1.00 → 0.90 | 7.30 → 6.75 | 9.30 → 9.30 |
| Paint runtime | 4.65 → 4.70 | 0.30 → 0.20 | 6.45 → 6.35 | 8.00 → 8.20 |
| Motion editor | 3.75 → 2.80 | 3.80 → 1.10 | 6.65 → 4.70 | 8.70 → 6.50 |
| Motion runtime | 2.00 → 2.20 | 0.70 → 0.70 | 3.90 → 3.80 | 6.40 → 6.00 |

The most consistent editor gains were on tall timelines. Readback-inclusive p95 was higher in only 2 of 24 Crowd comparisons and 1 of 24 Motion comparisons. Paint improved on the aggregate measure but was slower in 13 pairs. Station and Air Time still had higher aggregate editor p95 with readback included, despite lower submission p95. Their readback-inclusive p95 was higher in 14 and 12 pairs respectively. In the second, lighter batch, Station editor p95 went from 2.80 to 3.20 ms and Air Time from 3.50 to 3.55 ms. The timings do not isolate GPU rasterization from the forced copy, readback or browser scheduling.

All 14,688 short-window canvas hashes matched. Full loops matched a further 1,718 canvas frames and 859 editor snapshots comparing frame numbers, joint SVG attributes, selection geometry, labels and native controls. Neither player replaced its canvas. The scrolling tests covered 100 layers at both 96 and 410 frames. The full suite passed with 100% coverage. Local Lighthouse performance remained 100 on both desktop and mobile with 107 KiB transferred.

## Direct canvas capture and sprite export

At native resolution, sprite export now encodes the player canvas directly. A different backing resolution still uses a tile to resample at the authored size. Trimmed atlas frames take one pixel read each. The bounds scan looks for the first and last nontransparent pixels in each row, then copies the retained rectangle from that same buffer. Empty frames still keep one transparent pixel. Script-free sprite playback reuses immutable paths. The runtime also avoids repeating unchanged accessibility and visibility writes on native controls.

The player explicitly sets `willReadFrequently: false` when creating the drawing context to discourage Chrome from changing raster backends during repeated reads. Use `node tools/benchmark-playback.js PORT --all-frames --paint --motion --full-airtime` for the original staged capture. Add `--direct-readback` for native-size capture. Both methods hash the finished RGBA pixels. A browser may defer drawing until the read, so `readP95` includes that wait. The percentiles of separate phases do not add up to the total p95.

The local Chrome comparison alternated tabs and reversed their order every run. The following milliseconds are medians of 24 per-run results for staged capture on `c5dbe82` → direct capture on the update. The first 12 pairs preceded the native control change. This measures frame capture including rendering, excluding PNG encoding and hashing. Ordinary interactive playback does not read every frame.

| Project and player | Median through capture | Pixel read p95 | Total p95 through capture |
| --- | ---: | ---: | ---: |
| Station editor | 1.40 → 1.20 | 2.30 → 2.00 | 2.65 → 2.40 |
| Station runtime | 0.90 → 0.65 | 1.65 → 1.10 | 1.75 → 1.20 |
| Posing editor | 2.30 → 1.90 | 3.40 → 3.05 | 3.95 → 3.45 |
| Posing runtime | 1.85 → 1.60 | 2.85 → 2.70 | 3.25 → 2.95 |
| Air Time editor | 2.20 → 1.60 | 2.90 → 2.75 | 3.35 → 3.05 |
| Air Time runtime | 1.70 → 1.20 | 2.65 → 2.15 | 2.90 → 2.35 |
| Crowd editor | 2.45 → 2.15 | 2.75 → 3.15 | 3.50 → 3.90 |
| Crowd runtime | 1.85 → 1.60 | 2.25 → 2.10 | 2.65 → 2.60 |
| Exposures editor | 1.50 → 1.20 | 3.10 → 2.75 | 4.20 → 3.85 |
| Exposures runtime | 2.95 → 2.60 | 2.60 → 2.90 | 3.85 → 3.85 |
| Paint editor | 4.20 → 3.80 | 5.25 → 5.25 | 5.85 → 5.80 |
| Paint runtime | 2.90 → 2.60 | 3.80 → 3.80 | 3.95 → 3.95 |
| Motion editor | 1.95 → 1.60 | 2.80 → 2.75 | 3.45 → 3.40 |
| Motion runtime | 1.45 → 1.20 | 2.45 → 1.50 | 2.85 → 2.00 |

With the original staged method on both builds in a separate 12-pair comparison, Station editor p95 went from 2.65 to 2.75 ms and Air Time from 3.45 to 3.25 ms. Station's pooled editor p95 stayed at 2.70 ms. The gains above depend on removing the extra canvas copy. Crowd editor p95 was higher with direct capture despite the lower median.

All 22,032 short-window frame hashes matched. Another 1,718 full-loop frames matched in both capture modes against the previous staged build. An eight-frame Air Time atlas took eight pixel reads, down from 16, with identical decoded frames, sheet and metadata at 1×, 1.25× and 2×. Local Lighthouse performance scored 100 on both desktop and mobile at 107 KiB transferred.
