# AS3 Studio

**AS3 Studio 1.0 RC**

[Download flashERAS 1.0 RC for Mac](https://github.com/sikachristian/as3/releases/download/v1.0.0-rc.1/flashERAS-1.0-RC-arm64.dmg) · Apple silicon · macOS 14 or later

The signed and notarized Mac edition runs in its own window using AppKit and WebKit. Drag flashERAS to Applications and launch it. Node.js, Java and Apache Royale are included. Install FFmpeg and ffprobe separately for media conversions such as MP4 export.

If you used the earlier browser launcher, save any browser-only draft to Saved Projects or download a .as3studio copy before switching. The local project archive is shared, but WebKit has separate browser storage. See the [Mac build notes](tools/mac/README.md) to build from source.

Draw a scene, animate it on a timeline, and write ActionScript 3 to make it respond to clicks, keys and playback events. AS3 Studio compiles your scripts to JavaScript with Apache Royale and publishes a self-contained HTML file that runs in a modern browser without Flash Player.

[Get started](#run-locally) · [Editor guide](apps/desktop/README.md) · [AI assistant](#as3-assistant) · [Figma import](apps/figma/README.md) · [Compatibility](docs/compatibility.md) · [Contribute](#contributing)

![Pose Lab open in AS3 Studio with editable arm and leg joints, the document inspector and a 48-frame timeline](docs/studio.png)

**Project status** — A local-first release candidate with a working compiler and browser player. Flash Professional CS6 is the reference for authoring behavior. Studio implements a subset of AS3 and the Flash display APIs. Legacy project import is experimental. Keep a copy of your original files.

## Run locally

Use Node.js 24, npm 11, Google Chrome and Java 17. Set `JAVA_HOME` to your Java installation. On Apple Silicon Macs, setup can download a checksum-verified Temurin 17 runtime if `JAVA_HOME` is unset. Setup fetches and verifies Apache Royale 0.9.12 and its matching ActionScript formatter. Existing installations can run `npm run setup` to add the formatter. Allow network access for installation.

```sh
git clone https://github.com/sikachristian/as3.git
cd as3
npm ci --ignore-scripts
npm run setup
npm start
```

Open [AS3 Studio on localhost](http://127.0.0.1:4174/) in Chrome. Keep the terminal open and press Ctrl+C to stop the server. The editor and local recipes work without an OpenAI account or API key.

### Make your first interactive animation

1. Open **Northbound**. Choose **Test Movie**, click **Depart** and watch the train stop at frame 288. Use **Replay** to go back to the beginning.
2. Close Test Movie. Select the first frame and open **Actions** to see how a mouse listener starts the train. The source also lives in [start.as](examples/station/frames/start.as).
3. Change a keyframe and scrub the timeline. **Play** previews authored motion. **Test Movie** compiles and executes your scripts.
4. **Save** updates your [project archive](docs/project-archive.md). Use the arrow beside Save to make a copy or download an editable `.as3studio` file. **Publish** creates the HTML app you can share.

| Open this example | Try this |
| --- | --- |
| [Pose Lab](examples/Pose%20Lab.as3studio) | Drag a wrist or ankle, rotate a joint, then pose another frame. |
| [Reach](examples/Reach.as3studio) | Drag the gold target in Test Movie and compare the result with keyed animation. |
| [Timing Lab](examples/Timing%20Lab.as3studio) | Pause an independent MovieClip while the synchronized Graphic symbols advance. |
| [Welcome form](examples/form) | Submit a name with Enter or a click, then edit it again. |
| [Ink](examples/ink) | Draw a stroke, change color, undo and inspect the trace output. |

## Editor features

| Area | What you can do |
| --- | --- |
| Stage and artwork | Edit individual rectangle corners, oval arcs, rings, polygons and stars. Unite, intersect, punch and crop closed shapes. Edit variable stroke widths. Sample and transfer paint with the Eyedropper, Ink Bottle and Paint Bucket. Erase fills and strokes per instance, paint with round or angled brushes, draw cubic Pen paths, split handles, use Ink, Smooth or Straighten, optimize paths, reshape Bézier segments, merge solid fills on frame 1, transform bitmap fills and snap to a grid. |
| Timeline | Import numbered PNG and JPEG sequences as editable Graphics. Add scenes, labels, keys and blank frames. Resize rows, preview thumbnails, move or copy ranges across layers, reverse spans and transform poses across onion markers. Loop a selected interval. |
| Selection | Select with a marquee, freehand lasso or polygon. Align, space and move selected layers together. |
| Color | Save per-document swatches, edit gradient stops and alpha, drag gradient handles, set stroke caps and joins, and convert strokes to editable fills. |
| Layers | Nest folders, Shift-select ranges, Command-click or Ctrl-click separate names, drag groups and copy branches. Toggle visibility, lock and colored outlines. Use animated masks and nonprinting guides. |
| Library | Sort and preview symbols, organize folders, update shared bitmaps, replace compatible placements, trace bitmap regions into editable contours and select adjacent pixels with Magic Wand. |
| Symbols | Convert artwork with a registration point, edit linked definitions in place, make independent copies, and author MovieClip, Graphic and four-state Button symbols. |
| Motion | Split custom easing into up to 16 segments, edit property graphs, copy and rescale curves, insert property keys, split and join motion spans, drag Bézier handles for each property, reshape motion paths on the stage, follow a curved guide, orient to a path and exchange motion presets. Tween closed paths with angular or distributive blending, gradients and outlines. Pair up to 26 shape hints to control outline correspondence. |
| Character animation | Link branches, constrain individual joints and pose two- or three-bone chains with IK targets or FK rotation handles. Retime paired poses, adjust armature spring strength and damping, set joint limits, lock an angle, reverse the bend and bind individual limb mesh points. |
| Compositing | Animate per-instance tint and RGBA channels, preserve corners with nine-slice scaling, stack and reorder filters, change color, blur, glow and shadow, apply blend modes and save filter presets. |
| Text and controls | Break text into characters and editable outlines, set typography and alignment, build input fields and buttons, handle text changes and selection, and wire keyboard and pointer events to actions. |
| Video | Place video on the stage, in the Library or on a tracing guide. Sample FLV and browser video, extract an editable stereo track, resize, relink, trim synchronized instances, add playback controls, scrub and trigger custom and embedded FLV cues. |
| Accessibility | Set names, descriptions, tab order and keyboard navigation inside containers. Hide decorative objects from the published accessibility tree. |
| AS3 development | Edit default-package classes and interfaces. Debug mapped frame scripts in Chrome DevTools. Simulate keys, motion, location and two-finger input. |
| Sound | Drop WAV or MP3 clips on the stage or timeline, mix independent layers on the same frame, trigger sounds on button state changes, loop sounds, split and move streams, replace shared sources, drag stereo envelope points and trim markers, audition the mix, set pan and repeat count, and choose Event, Start, Stop or Stream cues. |
| Figma | Import selected frames or components from plugin JSON, preserve supported nested groups and layer order, then place editable parts or linked MovieClips. See the [supported subset](apps/figma/README.md). |

## AS3 Assistant

Open **AS3 Assistant** on the frame you want to edit. Name the target instances in Properties first. Choose a mode, enter a request and press Command+Enter or Ctrl+Enter.

| Mode | How it works |
| --- | --- |
| **OpenAI** | An optional model uses the Responses API to propose a structured plan for a frame script, interactive button or skeleton. Studio checks the proposed project with the local compiler. A failed generated script can receive one automatic correction attempt. |
| **Local recipe** | Two deterministic templates create a glowing playback button or an editable skeleton. They run offline without model calls. |

Try these prompts with the corresponding assets in your document.

- “When I click launchButton, go to the departure label and play. Trace the current frame.” Use OpenAI for custom event logic.
- `Make a glowing button that plays "intro".` Double quotes preserve the target name. If no matching artwork exists, the recipe can add a sample clip.
- “Rig my character with a skeleton.” For an existing arm, name sibling instances `leftUpperArm`, `leftForearm` and `leftHand` and set their pivots. If no complete chain exists, Studio can propose a sample rig.

Review the draft, use **Edit in Actions** for changes and **Apply** to accept it as one undoable edit. **Stop generating** cancels a pending request. Use **Test Movie** to verify the behavior. Successful compilation only checks the supported syntax and types.

### Configure OpenAI

Set `OPENAI_API_KEY` in the local server environment or an owner-only `.env.local` file at the repository root. Restart the server after changes. The optional `OPENAI_MODEL` setting defaults to `gpt-5.4-mini`. Choose a model that supports structured JSON responses. API billing is separate from the editor.

The local server sends the prompt, selection, frame information, stage dimensions, labels and instance metadata to OpenAI with `store: false`. It omits artwork bytes and existing scripts from the initial model request. A correction request can include the previous generated draft and a generic failure message. Keep secrets out of prompts, projects and shared files. Review the [implementation](apps/desktop/agent.js) and [assistant tests](tests/assistant.js).

## ActionScript and playback

Name a MovieClip instance `dial`, give its symbol at least two frames and put this script on frame 1 of its parent. In Test Movie, each click advances the dial by one frame.

```actionscript
import flash.events.MouseEvent;

stop();
dial.stop();
dial.addEventListener(MouseEvent.CLICK, step);

function step(event:MouseEvent):void {
    if (dial.currentFrame == dial.totalFrames) dial.gotoAndStop(1);
    else dial.nextFrame();
    trace("Dial", dial.currentFrame);
}
```

The player supports nested timelines, named children, library class instances, typed vectors, Graphics.drawPath with both winding rules, event capture and bubbling, timers, drag bounds, hit testing and a subset of binary I/O with ByteArray. It also supports typed error handling and a keyboard-operated ComboBox with a DataProvider. Check [compiler declarations](packages/compiler/api/flash), [runtime code](packages/runtime/index.js) and [behavior tests](tests/browser) before relying on a specific API.

## Formats and limits

| Format | What survives |
| --- | --- |
| `.as3studio` | Editable Studio document with scene data, scripts and embedded assets. Use this as your working copy. |
| Photoshop PSD | Select layers, import as keyframes or use the saved composite. Supports basic raster masks and approximate editable text in 8-bit RGB documents. |
| HTML | Interactive playback, compiled AS3, controls and audio in a standalone file. Audio starts after user interaction. |
| SVG | Current frame with editable paths, text, groups, gradients, embedded images and supported masks. Unsupported effects are listed in the file. |
| PNG sequence and sprite sheet | Transparent frames with JSON timing, offsets and rectangles. Optional MaxRects packing, trimming, stacking, padding and extrusion. Scripts, native controls and audio are omitted. |
| CreateJS | Offline EaselJS sprite sheet, reusable sprite factory, preview and report listing frame actions to translate. The sprite is flattened. |
| [MP4](apps/desktop/README.md#mp4-video) | H.264 video with optional AAC stereo sound from the main timeline and nested MovieClips. Requires local FFmpeg. |
| QuickTime MOV | Lossless PNG frames with alpha and optional stereo PCM. Right-click Export MP4 for range and duration controls. |
| WAV | Export the timeline or a frame range as 16-bit stereo PCM at 44.1 kHz. |
| WebM | VP8 timeline capture with stage background and optional stereo Opus audio. Requires browser encoding support. |
| Animated GIF | Export a looping or single-play frame range with optional transparent background, up to 50 fps. No sound. |
| SWF | Silent bitmap-frame export. Import extracts supported JPEG2 image records from FWS/CWS files. Original code, vectors, audio and display-list timing are lost. |
| XFL / FLA beta | Recover nested artwork, frame animation, selected classic and shape tweens, masks, effects and local media from XFL folders and ZIP archives. Export supports named scenes with shared rectangular layers, frame labels, comments, anchors, locks, guides and sampled transforms. Adobe CS6 round trips remain unverified. |

For a movie with a specific run time, choose **Duration in seconds** in [Video export options](apps/desktop/README.md#set-the-length-of-a-movie-or-sound-export). For a legacy project, review the [media recovery limits](apps/desktop/README.md#recover-xfl-media-and-shape-animation) and keep the original archive.

**Use trusted projects only.** Test Movie runs generated code. Keep the server on loopback. Check the [editor guide](apps/desktop/README.md) for file-size limits and the [compatibility guide](docs/compatibility.md) for runtime limits. Longer armatures and complex shape interpolation still have known gaps.

## Build and embed

```sh
npm run build
npm run preview
```

Open the [station example](http://127.0.0.1:4173/) or its [bundled version](http://127.0.0.1:4173/bundled.html). Edit [Main.as](examples/station/src/Main.as), [frame scripts](examples/station/frames) or [project.json](examples/station/project.json), rebuild and reload. Build and test commands replace generated files in `build/`, `dist/` and `coverage/`. Keep source elsewhere.

For a static deployment, serve the contents of `dist/`. For a bundler, install the runtime tarball from `build/` and copy the generated `dist/project.js` into your app.

```js
import { createPlayer } from "@sikahaus/runtime";
import project from "./project.js";

const player = await createPlayer({
  container: document.querySelector("main"),
  project,
  autoplay: true,
});

player.pause();
player.resize();
player.resume();
// When removing the player
player.destroy();
```

## Contributing

Start with a small reproducible project and the expected result. For compatibility work, include the relevant Adobe API or manual section, player version and a failing behavior test. Distinguish planned features from behavior verified by tests.

- [Desktop editor](apps/desktop) owns authoring, import, assistant and preview.
- [Scene validation](packages/scene) checks shared symbol and placement data.
- [Compiler](packages/compiler) maps frame scripts to AS3, invokes Royale and builds the export.
- [Runtime](packages/runtime) implements playback and provides TypeScript declarations.
- [Tests](tests) cover compilation failures, browser interaction, rendered pixels, offline exports and package consumption.

Install FFmpeg with libx264, AAC and FFprobe on your PATH for video export tests. Run `npm test` before opening a pull request. Set `CHROME_BIN` for a custom Chromium executable. The [Woodpecker workflow](.woodpecker.yml) runs the suite on Linux. The coverage gate requires 100% of measured lines, statements, functions and branches in executable app and package code. Declarations, test code, dependencies and duplicate generated bundles are outside the metric. Coverage measures exercised code. Flash compatibility requires separate behavior checks.

[Binary FLA recovery and media extraction](docs/binary-recovery.md) · [98 Studio authoring reviews](docs/flash-authoring.md) · [1.0 RC test results](docs/verification.txt)

## License

Original AS3 Studio code is available under the [MIT License](LICENSE). [Inter](apps/desktop/Inter-LICENSE.txt) and [Lucide](apps/desktop/Lucide-LICENSE.txt) retain their own licenses. Apache Royale and other dependencies retain their upstream terms. See [architecture and distribution notes](docs/architecture.md) before redistributing the toolchain.

AS3 Studio is an independent project. Adobe and OpenAI do not sponsor or endorse it.
