# AS3 Studio · local MVP

[Editor guide](apps/desktop/README.md) · [Figma import](apps/figma/README.md) · [Woodpecker](https://ci.castgenx.com/repos/8) · [the studio PRD](PRD.md) · [PDF](PRD.pdf) · [Feature audit](docs/features.md) · [Architecture and licensing](docs/architecture.md) · [Compatibility](docs/compatibility.md)

Create an animation or interactive UI using a local Chrome-based authoring workspace and JavaScript generated from a limited AS3 profile. The editor, Test Movie and published site share the player. Use trusted projects only. There is no signed installer yet.

## Run locally

Use Node 24.22.1, npm 11 and Google Chrome. On Apple Silicon, setup can install a checksum-pinned Temurin 17 JRE under .tools. Otherwise set JAVA_HOME to a Java 17 installation first. Run from the project root.

```sh
npm ci --ignore-scripts
npm run setup
npm test
npm start
```

Open [the project chooser](http://127.0.0.1:4174/). Choose New project, Northbound, Welcome form, Ink, Reach or Timing Lab. Save writes an editable document. Publish builds a self-contained HTML app.

Open [Reach](examples/Reach.as3studio) from Animation Labs. Choose Test Movie and drag the gold wrist to pose both limbs. Press Play to animate the wrist, then Return to A to reset. The editable AS3 exposes the drag bounds, mouse listeners and playhead controls.

To compare symbol playback, select [Timing Lab](examples/Timing%20Lab.as3studio). Test Movie shows the same dial as an independent MovieClip and three synchronized Graphics. Start the parent, pause the independent clip and step the parent to inspect individual frames. The [browser regression](tests/browser/timing.js) advances a controlled clock and checks the rendered hands offline.

For the separate CLI export, run `npm run preview`. Open [the station](http://127.0.0.1:4173/) or [the bundled version](http://127.0.0.1:4173/bundled.html). The clocks and signal move while the train waits. Click Depart. The train moves until frame 288. Activate Replay by keyboard. A click unlocks Web Audio and triggers one synthesized bell at departure.

Edit [Main.as](examples/station/src/Main.as), [start.as](examples/station/frames/start.as), [end.as](examples/station/frames/end.as) or [project.json](examples/station/project.json). Run `npm run build` and reload. No JavaScript editing is required. Build, dist and coverage are disposable. Keep source outside them.

| Location | Responsibility |
|---|---|
| apps/desktop | Project chooser, stage, library, timeline, AS3 editor and sandboxed Test Movie iframe |
| packages/scene | Validation of shared symbol and placement data |
| packages/compiler | AS3 bindings, Royale JS invocation, diagnostic mapping and publishing |
| packages/runtime | Private ESM player with declarations and no production dependencies |
| packages/preview | Loopback preview server with a file allowlist |
| examples/station, examples/form, examples/ink | Editable animation, UI and AS3 drawing application |
| tests | Negative builds, coverage enforcement and browser verification |
| tools | Environment bootstrap and preview launcher |
| build | Compiler output, logs, line mappings, local npm tarball and offline consumer |
| dist | Self-contained static HTTP export. No server-side compiler required |

The local npm package is a placeholder. Install the generated tarball in a bundler project and use the generated project module.

```js
import {createPlayer} from "@sikahaus/runtime";
import project from "./project.js";
const player = await createPlayer({container: document.querySelector("main"), project, autoplay: true});
player.pause();
player.resize();
player.resume();
player.destroy();
```

## Change policy

Keep 100% statement, line, function and branch coverage from the first change. Add a failing behavior test first. Run `npm test` before merging. Woodpecker is the only CI system. The workflow runs on pushes and pull requests on the Linux worker. GitHub Actions is disabled for this repository. Do not use coverage exclusions to hide product code. Add a coverage adapter before introducing another production language. Include failure cases, reference expectations and regression fixtures for every claimed API. Coverage cannot prove semantic equivalence.

The gate measures executable JS in apps and packages, including the installed runtime, Figma exporter under a test host, plus the station entry and emitted AS3 module. Unmeasured JS/TS application files fail the run. Declarations, compiler-only type stubs, dev bootstrap, launch commands, tests, dependencies and duplicate generated bundles are outside the metric. The bundle also runs without instrumentation. [Verification record](docs/verification.txt).
