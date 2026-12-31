# flashERAS

**Draw on the Stage. Animate on a timeline. Give it a little ActionScript.**

flashERAS is a free, open-source animation and interactive app editor. It brings the Flash authoring workflow to modern browsers. Draw a scene, turn artwork into reusable symbols, and use ActionScript 1, 2 or 3 to decide what happens when somebody clicks, drags, or plays a sound. The offline web player runs supported AS1 and AS2 source through an interpreter. The editor compiles AS3 with Apache Royale. Your audience needs no Flash Player.

[![Buy me a coffee](docs/images/buy-me-a-coffee.svg)](https://buymeacoffee.com/christiansika)

## Get flashERAS 1.0 RC

| [Download for Windows (.exe)](https://github.com/sikachristian/as3/releases/download/v1.0.0-rc.1/flashERAS-1.0-RC-Setup-x64.exe) | [Download for Mac (.dmg)](https://github.com/sikachristian/as3/releases/download/v1.0.0-rc.1/flashERAS-1.0-RC-arm64.dmg) |
| --- | --- |
| Windows 10 and 11 · x64 | macOS 14 or later · Apple silicon |
| Build 1019 · Unsigned preview | Build 1019 · Signed and notarized |
| [Install on Windows](#install-on-windows) · [Windows SHA-256](https://github.com/sikachristian/as3/releases/download/v1.0.0-rc.1/SHA256-Windows-x64.txt) | [Install on Mac](#install-on-mac) · [Mac SHA-256](https://github.com/sikachristian/as3/releases/download/v1.0.0-rc.1/SHA256.txt) |

[Release notes](https://github.com/sikachristian/as3/releases/tag/v1.0.0-rc.1) · [Run from source](#run-locally) · [Demos](#try-the-demos) · [Export guide](#publish-an-app-or-render-a-movie) · [Editor guide](apps/desktop/README.md) · [Compatibility](docs/compatibility.md)

![Orbit Mixer’s Flux preset on the Stage with the Library open and all 180 frames fitted to the timeline](docs/images/flasheras-editor.png)

## Install on Windows

**Windows 10 and 11 use the same x64 installer.** There are no native ARM64 or 32-bit packages. Build 1019 passed [package checks on macOS](tools/windows/README.md#preview-test-scope). Native Windows startup, WebView2 rendering and file dialogs still need verification.

[Download the Windows installer](https://github.com/sikachristian/as3/releases/download/v1.0.0-rc.1/flashERAS-1.0-RC-Setup-x64.exe) and its [SHA-256 checksum](https://github.com/sikachristian/as3/releases/download/v1.0.0-rc.1/SHA256-Windows-x64.txt). To build the installer yourself, follow the [Windows build guide](tools/windows/README.md#build-the-installer).

### Install and launch

1. Check that [Microsoft .NET Framework 4.8](https://dotnet.microsoft.com/en-us/download/dotnet-framework/net48) or later is installed. Setup downloads the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/en-us/microsoft-edge/webview2/) if it is missing. For an offline installation, run Microsoft’s x64 Evergreen Standalone Installer first.
2. In the folder containing the EXE, run `Get-FileHash .\flashERAS-1.0-RC-Setup-x64.exe -Algorithm SHA256` in PowerShell. Compare the hash with `SHA256-Windows-x64.txt` before running Setup. The preview is unsigned, so Windows may show an unknown publisher warning.
3. Run **flashERAS-1.0-RC-Setup-x64.exe**. Setup installs in `%LOCALAPPDATA%\Programs\flashERAS` for your account and adds a Start menu shortcut. You can also select **Create a desktop shortcut**.
4. Open **Start → flashERAS**. Check **Help → About flashERAS** for the build number. Open **Orbit Mixer** and press **Ctrl+R** to try the interactive controls.

The installer includes Node.js, Java 17, Apache Royale and the AS3 formatter. For timeline conversion, add FFmpeg and ffprobe to your `PATH`, then restart flashERAS. The optional background renderer requires Chrome.

### Windows shortcuts

| Action | Shortcut |
| --- | --- |
| New project / Open project | **Ctrl+N** / **Ctrl+O** |
| Save / Save As | **Ctrl+S** / **Ctrl+Shift+S** |
| Create a Library symbol | **Ctrl+F8** |
| Test Movie | **Ctrl+R** |
| Export an editable `.as3studio` project | **Ctrl+Shift+E** |
| Publish HTML or a web app | **Ctrl+Shift+P** |
| Open video export settings | **Ctrl+Shift+M** |
| Open Edge DevTools | **F12** |

**Moving between computers?** The Save command keeps projects in `%USERPROFILE%\.as3-studio`. Use **File → Export Project** to make a portable copy, then **Open Project** on the other computer.

**Updating or removing flashERAS?** Close the editor before running a newer installer. To uninstall, find **flashERAS** under **Settings → Apps** and choose **Uninstall**. The local project archive stays in your profile.

## Install on Mac

1. Open the DMG, drag **flashERAS** to **Applications**, and launch it there.
2. Choose a demo and click **Test Movie** to run the interactive project. Use **Play** to preview the timeline without running scripts.
3. Use **File → Save** for the local [project archive](docs/project-archive.md) or **File → Export Project** for a portable `.as3studio` file.

The [public DMG](https://github.com/sikachristian/as3/releases/tag/v1.0.0-rc.1) includes Cutroom, Clockbloom and Petal Post. See the [Mac packaging guide](tools/mac/README.md) to build from source. The app uses AppKit and Apple WebKit in its own window. It includes Node.js, Java and Apache Royale. The optional background renderer requires Chrome. Install FFmpeg and ffprobe separately for MP4, MOV, GIF and media conversion.

**Upgrading from the browser launcher?** Save browser-only drafts to Saved Projects or export a project file before switching. The local archive is shared. Browser storage is separate. You’ll still see the earlier name AS3 Studio in some developer tools, paths and documents.

## Use ActionScript 1, 2 or 3

**New Project** lets you choose a language. To change an existing project, open **Actions → Current frame**, select the language and click **Apply**. This keeps all frame text as written, so review it before switching. Older `.as3studio` files default to AS3.

- **AS1 and AS2** support frame actions and instance handlers. Select a clip, open **Actions → Selected instance** and try `on (release) { trace("Clicked"); }`. For AS2, add classes and interfaces in **Actions → AS2 classes**. Set **Linkage ID** and **AS2 class** in Properties.
- **Older FLAs** open through **Open Project**. Use **Open XFL folder** for unpacked documents. Check the linked action count in **Actions**, then inspect the frames and instances. Hover over the status text for the full import report. [Reopen the original](docs/opening-fla.md#resaved-files-and-detailed-vector-exports) to retry resaved binary documents, [wide embedded backgrounds](docs/binary-recovery.md) and larger vector timelines. **Recovered frame** restores the imported text to the editor for review. Keep the original file and export an editable project copy.
- **Play** previews artwork. **Test Movie** runs scripts. **Publish → Standalone HTML** produces an offline player. Only test or publish source you trust.

### Classic projects in build 1019

Both [desktop installers](#get-flasheras-10-rc) include local SWF playback and expanded AS1 and AS2 support. If you have an earlier build, save your work, quit flashERAS and install the update. Your saved projects stay in the local archive.

- **Actions → Local files** attaches a folder or selected files. Edit an attached `.as` file, reference it with `#include "setup.as"`, then click **Apply files**. Classes, images, audio, XML and data can travel with the project. Test Movie and HTML exports resolve the supplied files offline.
- **Actions → Selected instance → Recovered instance** brings back an imported button or clip handler for review. Use **Apply** to keep it. ZIP FLAs and XFL folders can supply local AS1 and AS2 source files alongside the timeline.
- **Test Movie** now supports more Flash 4 actions, AS2 interfaces and inheritance, MX controls and tweens, scriptable text ranges, BitmapData drawing, filters, local video and input focus. Try the [class, data and playback examples](docs/classic-actionscript.md).
- **Projects → Play SWF** runs an existing FWS or CWS file locally in an isolated Ruffle player. You can pause, restart or close it. **Open Project** still extracts editable bitmap frames from supported SWFs.

Try the [AS1 frame action](docs/classic-actionscript.md#try-a-frame-action) or the [clickable AS2 clip](docs/classic-actionscript.md#make-a-clickable-clip-in-as2). The [compatibility guide](docs/classic-actionscript.md#compatibility-by-feature) lists tested operations and remaining limits. Some Flash APIs, component libraries and external services remain unavailable.

### Play an original AS2 game

Try **Firey’s Candy Bar Adventure** with your own copy of the [original files](docs/opening-fla.md#candybar-adventure-verification). The game files stay outside this repository.

1. **Play the original.** From **Projects → Play SWF**, select `CandyBarAdventure.swf`. Click **Play** on the wrapper, then choose **Eat!** or **Unwrap**. Use **Restart** to try the other choice.
2. **Explore the source.** Close the player and use **Open project…** to select `CandyBarAdventure.fla`. Check for **AS2 · 18 of 18 actions linked**. Click **Fit** on the timeline to see all 1,040 frames.
3. **Find the first decision.** Enter `46` in **Frame**, press **Tab** and open **Actions → Current frame**. The `stop()` call holds the title screen until you click **Play**. On frame 148 another `stop()` waits for your choice.
4. **Run the source.** Close Actions and choose **Test Movie** (**⌘R** on Mac or **Ctrl+R** on Windows). Click **Play** on the wrapper and choose **Eat!** or **Unwrap**. Close the preview with **×** to return to the same frame and timeline zoom.
5. **Keep a copy.** Use **File → Export Project** to save your edits or **Publish → Standalone HTML** to play offline in a browser.

**Mac preview fix.** Build 1019 fixes a freeze when opening Actions, Publish or Test Movie on long FLA timelines. If you see **Compiling ActionScript…** indefinitely in build 1018, [install the update](#get-flasheras-10-rc). Choose **flashERAS → About flashERAS** to check the build number.

## Try the demos

### Petal Post

**[Download the offline game](demos/Petal-Post.html?raw=1)** · [Editable flashERAS project](examples/Petal%20Post.as3studio) · [Controls and AS3 source](examples/petal-post)

Briar the rabbit courier has a letter for Princess Poppy. Cross 25 floating gardens, collect hidden notes and challenge five guardians. Each garden has a mailbox checkpoint and unlimited retries.

[![Petal Post with Briar and Princess Poppy on two floating islands](docs/images/petal-post.png)](examples/petal-post)

Open the downloaded HTML in a browser and choose **Play**. Point to either side of Briar to walk, click to jump and double-click to run. Hit the gold box from below. Press **P** for a four-digit route code. Use **Route Map → Enter Route Code** to return to that level later.

Choose **Examples → Interactive → Petal Post → Test Movie** or open the downloaded `.as3studio` file and press **⌘R** on Mac or **Ctrl+R** on Windows. Edit the hidden messages under **Classes & interfaces → Routes**.

### Cutroom

**[Download the offline editor](demos/Cutroom.html?raw=1)** · [Six-minute video tutorial](demos/cutroom/Tutorial.mp4?raw=1) · [Build it in AS3](examples/cutroom/README.md) · [Sample edit](demos/cutroom/Studio.cutroom?raw=1)

Cutroom is a video editor built as a one-frame flashERAS movie. Open the downloaded HTML in a desktop browser and choose **Open / Import → Studio.cutroom**. Press **Space** to watch Clockbloom dissolve into Orbit Mixer at four seconds.

[![Cutroom showing Source, Program, a four-channel mixer and an eight-second edit](docs/images/cutroom.png)](examples/cutroom/README.md)

To edit your own footage, import local files, set **In** and **Out** in Source and drag shots to V1 or V2. Put music on A1 or A2. Use **Blade**, **Ripple** and **+ Marker** to shape the cut. Select a clip and click **Cut** to cycle transitions. Set levels and pan in the mixer. **Save project** includes your original files in a portable `.cutroom`. Use **MP4** or **WebM** to render the sequence in real time.

To edit Cutroom itself, open **Examples → Interactive → Cutroom → Test Movie** on either platform. Click **Open sample** above the empty Stage to load the bundled edit without a file picker. For your own files, click **Open / Import** or **+ Import**, or drag them onto the Stage. Click **Save Sequence…** above the Stage to save each result. The [tutorial](examples/cutroom/README.md) covers the editable [project](examples/Cutroom.as3studio), named symbols, runtime API, sample footage, [subtitles](demos/cutroom/Tutorial.srt) and codec and memory limits. After local setup use `npm run demo:cutroom` to rebuild it and `npm run test:cutroom` to verify the workflow with Chrome, FFmpeg and FFprobe.

### More interactive demos

**[Play Clockbloom offline](demos/Clockbloom.html?raw=1)** · [Editable project](examples/Clockbloom.as3studio) · [How to play](#clockbloom) · [Demo files](demos)

Download the HTML and open it in a browser. Draw a mark to stop a clockwork insect, choose upgrades and defend the last flower from the Brass Queen. The file includes the source viewer and an editable copy of the game.

| [Orbit Mixer](examples/Orbit%20Mixer.as3studio) | [Pulse Grid](examples/Pulse%20Grid.as3studio) |
| --- | --- |
| ![Orbit Mixer’s Bloom preset with a rotating pink and gold contour and speed, width and height sliders](docs/images/orbit-mixer.png) | ![Pulse Grid playing a five-track, sixteen-step beat at 150 BPM](docs/images/pulse-grid.png) |
| Switch between Flux, Bloom and Wave. Drag the speed, width and height controls, reverse the rotation or pause to study a shape. | Build a beat with 80 pads and five embedded samples. Mute a row, try three tempos, shuffle the pattern or restore the starting groove. |

Both projects are editable. Open frame 1 in **Actions** to inspect the event handlers, or double-click a symbol to edit its artwork. In Pulse Grid, click **Play loop** inside Test Movie to start the sound. Changes made during playback last for that session.

Pulse Grid uses the [Clipabay Free Drum Kit](https://clipabay.com/free-drum-kit) by Black Ribbon Studios ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)). The kick, snare, closed hat, clap and A1 bass are trimmed and mixed at 44.1 kHz. All five sounds travel with the project and work offline.

[Ink](examples/ink) is a drawing studio with eight tools. In **Test Movie**, draw a line, switch to **Bézier**, and pull the lime handles to bend it. Try a partial erase, fill a closed shape with Bucket, or pick a color from the canvas. Undo works even after Clear. [See the controls](apps/desktop/README.md#run-the-examples).

![A purple planet drawn in Ink with Bézier handles shaping a neon ring and all eight tools visible](docs/images/ink.png)

[Air Time](examples/Air%20Time.as3studio) uses the Pose Lab rig for a three-second jump loop. Scrub from the crouch on frame 17 through takeoff on 24, the apex on 34 and touchdown on 44. Frame 51 shows how the knees absorb the landing. Change the foot targets to edit the leg poses or adjust the upper arms to change the swing.

### Clockbloom

**[Clockbloom](examples/Clockbloom.as3studio)** is a playable flashERAS proof of concept. Choose **Examples → Interactive → Clockbloom → Test Movie** (Ctrl+R on Windows or ⌘R on Mac). The timeline's Play button previews the artwork. Test Movie runs the ActionScript.

![Clockbloom’s Brass Queen and her guards approaching the clockwork flower](docs/images/clockbloom.png)

Protect the flower through four waves. Draw a dash, slash, V or loop with a mouse or finger, tap a mark, or press **1–4**. One stroke clears every matching insect. Choose a workshop upgrade with **1–3** between waves and clear the guards when the Brass Queen raises her shield. **Enter** starts a run, **Space** spends a charged time stop, **P** pauses and **M** toggles sound.

After [local setup](#run-locally), run `npm run proof:clockbloom` and open `build/clockbloom/flashERAS - Clockbloom.html` offline. The timeline follows the running game. **View AS3** pauses playback to show the source and **Get project** downloads the editable file. Run `npm run test:clockbloom` to exercise the game, project round trip and offline demo in Chrome.

### Interactive examples

Switch **Examples → Studio** to **Interactive** and choose **Test Movie**. Pose **Pip**, try **Peek**’s simulated login, scrub **Relay**’s three original tracks or explore six animated controls in **Switchboard**. [Read the ActionScript, try the projects and see the Rive references](examples/interactive).

Explore [Pose Lab](examples/Pose%20Lab.as3studio) for joint constraints, [Reach](examples/Reach.as3studio) for inverse kinematics, and [Timing Lab](examples/Timing%20Lab.as3studio) for independent playheads.

### Arrange the tools and preview a timeline

Open **Select**, **Draw**, **Shapes**, **Color** or **Insert** in the left sidebar. Drag a palette by its title to keep it open beside the stage. You can keep several palettes open, close one with **×** or dismiss them all with **Escape**. The grid button switches between grouped palettes and the full tool list.

Open **Air Time** and click **Play** beside **Timeline** for continuous playback. Press **Enter** to play once. Use the buttons on either side of Play to step through poses or jump to either end. Select a range and click **Loop frames** to repeat it. The **…** menu includes sound and timing options. The playback controls stay visible when you collapse the timeline.

### Create and file Library items

In **Library**, click **+** or press **⌘F8** (**Ctrl+F8** on Windows). Enter a name, pick MovieClip, Graphic or Button, then press **Enter** or **Create**. The form stays in the panel so you can keep using the stage. **Escape**, **Cancel** or a second click on **+** closes it. Use **F8** to convert selected artwork.

Enable **Auto-sort into type folders** in **Library** or **Organize…**. Existing and future items move into MovieClips, Symbols (graphics), Buttons, Images, Videos, Sounds, Text, Inputs or Components. Existing subfolders stay under the matching type. Expand a folder or search by name or path. Turning sorting off keeps the current folders. Choose **Undo** immediately after enabling it to restore the previous layout. [More on symbols and folders](apps/desktop/README.md#work-with-symbols).

On Windows and Mac, **Window → Reload Editor…** can return to Projects if the editor stops responding. Save first if possible. Reloading can discard unsaved edits and interrupt exports.

### Draw and edit gradients

Select a shape or stroke and choose **Color → Gradient fill**. With nothing selected, drag to draw a gradient rectangle. For another primitive, choose its shape tool before clicking **Gradient fill**.

In **Properties → Gradient**, choose **Linear gradient** or **Radial gradient**. Click the ramp to add stops and drag them to reposition colors. Each stop has its own opacity. Drag the mint center on stage to move the fill, the endpoint to resize it, or the offset handle to rotate it. Hold Shift to rotate in 45° steps. **Angle** also accepts degrees. Radial fills have a separate focus handle.

Choose **Finish gradient** to hide the handles. **Reset gradient transform** recenters the fill without removing color stops.

## Publish an app or render a movie

| Goal | Workflow |
| --- | --- |
| Share one interactive file | **Publish → Standalone HTML** bundles the player, artwork, scripts and media. |
| Make an installable web app | **Publish → Installable PWA · ZIP** creates the player, manifest, icons and offline service worker. Extract the ZIP into its own directory on an HTTPS site or localhost. Open it online once, then use the browser’s Install or Add to Home Screen command. |
| Render a timeline | On the desktop, choose **File → Export Video**. In any edition, right-click **Export MP4** for range, duration, audio and format options. |
| Render in the background with Chrome | Check **Render in headless Chrome** for MP4, MOV, GIF or WebM. This uses a separate local Chrome session. Leave it unchecked to use the editor’s renderer. |

Video exports capture authored animation and supported timeline audio. For live controls, frame scripts, or the drum sequencer’s interactive sound, choose HTML or PWA. A PWA needs a web server for installation. Opening its ZIP or double-clicking the extracted index file won’t register the service worker.

## What you can build

- **Vector animation** with drawing tools, reusable symbols, masks, custom easing, frame-by-frame editing, and motion paths.
- **Character rigs** with linked joints, pose controls, IK and FK.
- **Interactive projects** with named MovieClips, nested timelines, mouse and keyboard events, sound, and AS1, AS2 or AS3 frame scripts.
- **Production assets** including SVGs, PNG sequences, packed sprite sheets, WAV audio and video.
- **Recovered projects** from supported XFL and FLA content. Recovery is experimental. Keep the originals and work from copies.

This release candidate implements a subset of Flash and all three ActionScript generations. Review the [compatibility notes](docs/compatibility.md) before planning a migration.

## Run locally

Use Node.js 24, npm 11, Google Chrome and Java 17. Set `JAVA_HOME` to your Java installation. On Apple Silicon Macs, setup can download a checksum-verified Temurin 17 runtime if `JAVA_HOME` is unset. Setup fetches and verifies Apache Royale 0.9.12 and its matching ActionScript formatter. Existing installations can run `npm run setup` to add the formatter. Allow network access for installation.

```sh
git clone https://github.com/sikachristian/as3.git
cd as3
npm ci --ignore-scripts
npm run setup
npm start
```

Open the full localhost link printed in the terminal. Each launch uses a new port and a private access key. Keep the link private and use **Save** before quitting. Browser recovery drafts belong to that launch, while saved projects remain available in the archive. On macOS, `Open AS3 Studio.command` opens the link in Chrome for you. Keep the terminal open and press Ctrl+C to stop the server. The editor and local recipes work without an OpenAI account or API key.

The project chooser loads first. Open a saved project, create a new one or choose an example to load the editor and player. The first project may take a little longer to open. Choose **Ink** to load the drawing studio example on demand. The local server automatically compresses large public assets with Brotli or gzip. The editor loads format-specific tools such as XFL, SVG and WebM when you use them. Scrub the timeline or enter a frame number to move the playhead without rebuilding the frame grid.

To check performance, run `node tools/benchmark.js`. The benchmarks start a private, temporary Studio server by default. It opens a separate Chrome profile and measures startup transfer, the time from selecting Station to its first stage canvas, and frame changes on a generated 30-layer project. Run `node tools/benchmark-playback.js` to measure editor and standalone rendering on five animated projects. Add `--paint` to include a sixth project with 32 moving copies of a brush stroke. Add `--motion` to test 240 instances that move and scale with custom cubic easing. Add `--all-frames` to hash every measured frame in each player. The default run covers 36 frames per project. Add `--full-airtime` to measure all 90 frames of Air Time, or `--full-loops` to measure one complete root timeline for each project. To benchmark an existing Studio instance, pass its port number and set `AS3_STUDIO_CAPABILITY` in your environment to the private fragment from its launch link. Each JSON line includes frame times in milliseconds, canvas replacements and five pixel hashes by default. Compare `submit` and `submitP95` for the median and 95th percentile through frame submission. The corresponding `median` and `p95` include copying and reading back the finished pixels. All timings exclude the first four frames. By default the benchmark copies the stage to a separate canvas before reading it, preserving the historical comparison. Add `--direct-readback` to measure the native-size sprite capture path. The `readback` field names the method, `copyP95` measures the staging copy (zero in direct mode) and `readP95` measures the pixel read, which may include deferred raster work. See the [performance review](docs/performance.md) for the test setup, Lighthouse results and remaining work.

See the [Mac packaging guide](tools/mac/README.md) and the [Windows installer guide](tools/windows/README.md) for desktop builds.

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
| AS3 development | Edit default-package classes and interfaces. Debug mapped frame scripts in Edge DevTools on Windows, Web Inspector on Mac or Chrome DevTools in the browser. Simulate keys, motion, location and two-finger input. |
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

### Configure OpenAI when running from source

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
| SWF | **Play SWF** previews local FWS/CWS movies. **Open Project** extracts supported JPEG2 images. Export creates a silent bitmap sequence. Compiled scripts cannot be edited. |
| XFL / FLA beta | Recover supported AS1 and AS2 frame and instance actions, nested artwork, frame animation, selected classic and shape tweens, masks, effects and local media from XFL folders and ZIP archives. Export supports named scenes with shared rectangular layers, frame labels, comments, anchors, locks, guides and sampled transforms. Adobe CS6 round trips remain unverified. |

For a movie with a specific run time, choose **Duration in seconds** in [Video export options](apps/desktop/README.md#set-the-length-of-a-movie-or-sound-export). For a legacy project, review the [media recovery limits](apps/desktop/README.md#recover-xfl-media-and-shape-animation) and keep the original archive.

**Use trusted projects only.** Test Movie runs generated code. Keep the server on loopback. Check the [editor guide](apps/desktop/README.md) for file-size limits and the [compatibility guide](docs/compatibility.md) for runtime limits. Longer armatures and complex shape interpolation still have known gaps.

## Build and embed

```sh
npm run build
npm run preview
```

The command-line build uses a separate timeline fixture. Open the [station example](http://127.0.0.1:4173/) or its [bundled version](http://127.0.0.1:4173/bundled.html). Edit [Main.as](examples/station/src/Main.as), [frame scripts](examples/station/frames) or [project.json](examples/station/project.json), rebuild and reload. Build and test commands replace generated files in `build/`, `dist/` and `coverage/`. Keep source elsewhere.

For a static deployment, serve the contents of `dist/`. When using the unbundled entry point, deploy all generated JavaScript modules alongside `player.js` and preserve their filenames. The [performance review](docs/performance.md) maps the editor, inspector, binary FLA recovery and player modules to their responsibilities and includes before-and-after frame timings. For a bundler, install the runtime tarball from `build/` and copy the generated `dist/project.js` into your app.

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

For a player whose artwork geometry stays fixed, pass `staticArtwork: true` to `createPlayer` to reuse circle, rounded rectangle and brush paths across frames. Instances can still move, rotate and scale. Leave this option off if your code edits coordinates or brush points in place. Studio enables it automatically for isolated preview copies and rebuilds them after edits.

## Contributing

Start with a small reproducible project and the expected result. For compatibility work, include the relevant Adobe API or manual section, player version and a failing behavior test. Distinguish planned features from behavior verified by tests.

- [Desktop editor](apps/desktop) owns authoring, import, assistant and preview.
- [Scene validation](packages/scene) checks shared symbol and placement data.
- [Compiler](packages/compiler) bundles the AS1 and AS2 interpreter, compiles AS3 with Royale and builds the export.
- [Runtime](packages/runtime) implements playback and provides TypeScript declarations.
- [Tests](tests) cover compilation failures, browser interaction, rendered pixels, offline exports and package consumption.

### Run the tests

For the Windows preview, see [Verify a build](tools/windows/README.md#verify-a-build). The installer test uses a clean Windows account to install the app, exercise the editor and WebView2, then check updating and uninstalling.

After [local setup](#run-locally), install Chrome, unzip, FFmpeg with libx264 and AAC, and ffprobe. Set `CHROME_BIN` for a custom Chromium executable. Run `npm test` before opening a pull request. It includes the Orbit Mixer and Pulse Grid offline export tests. Run those alone with `node tests/browser/mac-exports.js`.

For a full local pass, run the main suite and the additional browser workflows from the repository root.

```sh
npm test
npm run test:languages
node tests/browser/interactive.js
npm run test:clockbloom
npm run test:cutroom
npm run test:petal-post
```

The language suite imports synthetic binary and ZIP FLAs, checks local classes, includes and instance edits, then tests saved projects, offline rendering, controls, AS3 switching and generated AVM1 movies. Run `npm run test:fla -- "/path/to/folder"` for a read-only import and compile report on your own files. The optional [CandyBar Adventure checks](docs/opening-fla.md#repeat-the-playback-checks) run five clicks in both Test Movie and the offline HTML export. They also check local SWF playback separately.

In the [build 1018 checks](docs/classic-actionscript.md#build-1018-checks), 92 local FLAs imported and all 52 projects identified as AS2 compiled. The collection check leaves scripts inactive. Separate playback tests cover AS1 and AS2.

Petal Post checks the editor and offline controls, then completes all 25 levels with mouse events and again with keyboard events. Set `WEBKIT_BIN` to a Playwright WebKit launcher to repeat the run in WebKit.

Cutroom checks both media thumbnails and both monitors against decoded sample frames, then verifies the MP4 and WebM exports. To repeat it in WebKit, set `WEBKIT_BIN` to a Playwright WebKit executable and run `npm run test:cutroom` again. The [optional FLA import tests](docs/opening-fla.md) require local copies of the original files.

The [Woodpecker workflow](.woodpecker.yml) runs `npm test` on Linux. The coverage gate requires 100% of measured lines, statements, functions and branches in executable app and package code. Declarations, test code, dependencies and duplicate generated bundles are outside the metric. Flash compatibility requires separate behavior checks.

[Binary FLA recovery and media extraction](docs/binary-recovery.md) · [98 Studio authoring reviews](docs/flash-authoring.md) · [1.0 RC test results](docs/verification.txt)

## License

Original flashERAS code is available under the [MIT License](LICENSE). [Outfit](assets/flash-eras/Outfit-License.txt), [Inter](apps/desktop/Inter-LICENSE.txt) and [Lucide](apps/desktop/Lucide-LICENSE.txt) retain their own licenses. The desktop packages include [Ruffle](https://github.com/ruffle-rs/ruffle) and its MIT and Apache 2.0 licenses. Apache Royale and other dependencies retain their upstream terms. See [architecture and distribution notes](docs/architecture.md) before redistributing the toolchain.

flashERAS is an independent project. Adobe and OpenAI do not sponsor or endorse it.
