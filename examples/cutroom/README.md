# Build Cutroom in flashERAS

Build a video editor inside a one-frame ActionScript movie. By the end you’ll have a portable editor, an eight-second sequence with a music bed, and two rendered movies.

[Watch the six-minute screen recording](../../demos/cutroom/Tutorial.mp4?raw=1) · [English subtitles](../../demos/cutroom/Tutorial.srt) · [Open the editor offline](../../demos/Cutroom.html?raw=1) · [Get the finished sequence](../../demos/cutroom/Studio.cutroom?raw=1)

![Cutroom with Clockbloom in Source and Orbit Mixer in Program, a dissolve on V1 and a waveform on A1](../../docs/images/cutroom.png)

The recording shows flashERAS, the actual project source and the published editor. It includes synthetic English narration, a highlighted pointer, ten chapters and open captions below the workspace. The SRT contains the same narration with timings.

| Time | Follow along |
| --- | --- |
| 00:00 | Watch the cut at four seconds |
| 00:11 | Make a MovieClip in the Library |
| 00:33 | Build the Stage and name each instance |
| 01:45 | Wire frame events and the media runtime |
| 02:15 | Store, validate, split and undo regions in Sequence.as |
| 03:16 | Connect both monitors and publish HTML |
| 03:41 | Import media and mark a source range |
| 04:15 | Trim, ripple, add a marker and try an overlay |
| 04:49 | Dissolve between shots and mix the music |
| 05:11 | Reopen the project and render MP4 and WebM |

## 1. Choose what to open

| File | Open it in | What it contains |
| --- | --- | --- |
| [Cutroom.as3studio](../Cutroom.as3studio) | flashERAS → Open project | Editable symbols, placements, Main.as, frame actions and the Sequence class |
| [Cutroom.html](../../demos/Cutroom.html?raw=1) | A desktop browser after download | The compiled editor, ready to accept your own media offline |
| [Studio.cutroom](../../demos/cutroom/Studio.cutroom?raw=1) | Cutroom → Open / Import | The completed example edit and all three source files |
| Sequence.mp4 or Sequence.webm | A media player | The flattened result with mixed audio |

**Inside flashERAS**, choose **Examples → Interactive → Cutroom → Test Movie → Open sample**. This loads the bundled `Studio.cutroom` into an empty editor. The button disappears after a successful import to protect your edit. Save your work and restart Test Movie to return to an empty editor.

**For a quick browser test**, download the HTML and the finished sequence. Open the HTML, choose **Open / Import** and select `Studio.cutroom`. Press **Space**. At four seconds, the game dissolves into Orbit Mixer. To make the edit yourself, start with a fresh player and jump to [the practice edit](#7-cut-the-sample-by-hand).

**To build the editor**, use the current source tree or Mac build 1014. The earlier public 1.0 RC predates MediaDeck. The [local setup instructions](../../README.md#run-locally) cover Node.js 24, Java 17 and Apache Royale. From the repository root run the following commands.

```sh
npm ci --ignore-scripts
npm run setup
npm run demo:cutroom
npm start
```

Open the private localhost link printed by the launcher. Choose **Examples → Interactive → Cutroom**. The build command regenerates the editable example and published demo. Save your own copy under a different name before rebuilding. Installation needs network access. Editing and rendering local files in the published HTML work offline.

## 2. Make one symbol, then build the Stage

Try this first in a new practice document. Open **Library → +**, type **Monitor surface**, choose **MovieClip** and click **Create**. Click the scene breadcrumb to return to the root. Drag two instances of the same Library item onto the Stage. Give the placements different instance names in Properties. An instance name is how the script addresses one placement without changing the other.

The recipe in [build.js](build.js) creates the full layout from editable flashERAS definitions. It automates the repetitive placements. The shipped movie runs the compiled ActionScript and flashERAS runtime. It does not require the generator or Node.js to run. Open the Cutroom example to follow the rest of the tutorial.

1. Start with a 1440 × 900 scene at 30 fps and a one-frame root named `studio`. A frame label named `edit` gives the scene an identifiable entry point. The authoring timeline stays on frame 1. The separate edit list can span thousands of frames.
2. Use the `rect`, `button` and `text` helpers to place the menu, media bin, monitors, mixer and four timeline lanes. The monitor rectangles start at (315, 117) and (769, 117). The timeline starts at x = 152. Match the hit regions in `press` and `importButton` if you move controls.
3. Store the panel artwork in the `workspace` symbol. Place the dynamic surfaces and labels above it. Inspect the order at the bottom of [build.js](build.js), where `root.children.push` assembles the display list.
4. In Library, search for **Monitor surface**. Expand **MovieClips → Cutroom → Video**. One definition supplies both displays. Search for **Media poster** to see the same pattern in the bin.

| Symbol or field | Instances | Why it fits |
| --- | --- | --- |
| Monitor surface | `srcMonitor`, `pgmMonitor` | Both MovieClips are 416 × 234, a 16∶9 shape. Separate backing surfaces let one pause while the other plays. |
| Media poster | `poster0` through `poster4` | Five 80 × 45 placements show one page. Switching pages replaces their bitmaps and labels. |
| Workspace | `workspace` | One MovieClip groups the vector panels, controls and track backgrounds. Each shape remains editable. |
| Timeline | `lanes` | Its Graphics object draws the ruler, clips, trim handles, waveforms and selection when the edit changes. |
| Playhead | `playheadLayer` | The top MovieClip redraws the moving cursor, meters and drag preview on each frame. It leaves the static drawings intact. |
| Output text | `srcClock`, `pgmClock`, `statusLine`, `clip0` through `clip47` | Named TextFields let AS3 update readable text in place and expose the values to the player’s accessibility layer. |

The transport controls use vector rectangles, text and one root pointer handler. This matters during a drag. Crossing a thumbnail, a label and a waveform must still produce a single drop. A timeline of button states would add little here. Setting `mouseChildren` to false keeps the root as the target.

## 3. Connect ActionScript 3

Open **Actions → Main.as**. The document class extends MovieClip and declares a Boolean named `initialized`. Open **Current frame** for [Cutroom.as](Cutroom.as). Open **Classes & interfaces → Sequence.as** for [Sequence.as](Sequence.as). In a copy of the project, you can replace the contents of either panel with the corresponding file, then choose **Apply files** and **Apply**.

The following excerpts are landmarks in those files. Keep the imports at the top of the frame script and the listener registrations at the end.

```as3
stop();
if (initialized) return;
initialized = true;
this.mouseChildren = false;
var seq:Sequence = new Sequence();
var deck:MediaDeck = new MediaDeck(imported, report, validProject);
var g:Graphics = lanes.graphics;
var hud:Graphics = playheadLayer.graphics;
```

`stop()` holds the root on the editing screen. The guard prevents a second visit from attaching another copy of every handler. `seq` owns edit decisions. `deck` supplies local media to those decisions. The constructor receives a callback for successful imports, a status callback and a validator for portable projects.

| Event | Handler | What to inspect |
| --- | --- | --- |
| Mouse down | `press` | Pick a tool or remember the original clip and pointer position. |
| Mouse move | `move` | Calculate a candidate region. Preview a valid drop in white or a rejected one in red. |
| Mouse up or release outside | `release` | Commit a valid drop on the Stage and discard a canceled drag. |
| Click | `browse` | Open the picker when the press and release land on the same import button. Cancel to return to the Stage. |
| Mouse wheel | `scroll` | Page through the bin or pan a zoomed timeline. |
| Key down | `key` | Route shortcuts to the same editing commands used by the toolbar. |
| Enter frame | `tick` | Advance from elapsed time, show both pictures and draw the meters. |

## 4. Store decisions in Sequence.as

A region points to one Library asset. Four separate tracks are numbered from the top down. V2 is 0, V1 is 1, A1 is 2 and A2 is 3. Each region contains eight values.

```as3
// Orbit starts four seconds into the sequence and runs for four seconds.
var orbit:Array = [1, 1, 120, 0, 120, 1, 12, false];
```

| Index | Value | Meaning |
| --- | --- | --- |
| 0 | 1 | Second imported asset, Orbit |
| 1 | 1 | V1 |
| 2 | 120 | First occupied frame in the sequence |
| 3 | 0 | First frame read from the source file |
| 4 | 120 | Duration in frames. The end is exclusive. |
| 5 | 1 | Transition. 0 cuts, 1 dissolves, 2 fades in, 3 wipes. |
| 6 | 12 | Transition and optional audio fade duration in frames |
| 7 | false | Audio fade disabled |

At the default zoom each frame occupies four pixels. Frame 120 appears at x = 152 + 120 × 4 = 632. The inverse calculation in `position` converts a drag back into integer frames. `magnet` checks nearby markers, clip boundaries and the cursor. `accepts` rejects an occupied interval, locked track, incompatible file or trim beyond the available source.

Try splitting that Orbit region at timeline frame 180. The offset is 180 − 120 = 60. In `split`, `c.slice()` creates a second region. Its start becomes 180, its source in becomes 60 and its length becomes 60. The first region keeps its starting positions and shrinks to 60 frames. Only the first keeps the original transition. Both reference the same file.

`remember` saves a copied edit list before a change and clears redo. History keeps up to 80 states. Each region gets its own shallow copy because the eight fields are primitive values. Copying only the outer list would let a later trim change earlier undo states.

## 5. Drive video and sound from the same edit

```as3
deck.show(srcMonitor,srcMonitor.visible ? [[0,file,sourceFrame/30,1,1]] : [],roll == 1);
deck.show(pgmMonitor,seq.picture(cursor),roll == 2);
```

**Source** addresses one file and one source frame. **Program** calls `picture` to find every active video layer at the edit cursor. The five values sent for each layer are a playback key, media index, time in seconds, opacity and visible width fraction. Distinct playback keys allow two ranges of the same file to play simultaneously.

Start with V1 and draw V2 over it. During a twelve-frame dissolve, the incoming shot’s opacity advances from 1/12 to 1. A wipe advances the width fraction instead. When the preceding shot has spare source frames, it plays through the overlap. At the end of its source it holds the final available picture. With no layer underneath, a fade reveals the dark background.

`soundtrack` makes audio cues from the same regions. Each cue carries the asset, track, start, source offset, duration, gain, pan and fade duration. Divide the time fields by 30 at this boundary. A muted track contributes zero gain. When a track is soloed, only soloed tracks contribute. The fade duration is capped at half the clip so its ramps can meet safely.

## 6. Connect the runtime and publish

[MediaDeck.as](../../packages/compiler/api/fl/media/MediaDeck.as) declares the API that the AS3 compiler understands. [bindings.js](../../packages/runtime/bindings.js) exposes the implementation to the player. [media-deck.js](../../packages/runtime/media-deck.js) handles the operations that need browser or WebKit services.

- `browse` or dropping files on the Stage gives the running movie access to the chosen media. The runtime measures duration, makes a poster and samples audio peaks. Local object URLs supply video frames.
- `show` draws a list of layers into an instance bitmap. `listen` schedules decoded audio on the Web Audio clock. `level` samples a track for the meter.
- `render` connects a separate canvas video stream and the stereo mix to MediaRecorder. The AS3 call below shares the same picture and sound functions used for playback.

```as3
deck.render(kind,output,30,seq.end()/30,seq.picture,seq.soundtrack());
```

Choose **Test Movie**. Import files inside the movie. For each save or render in Test Movie, click **Save Sequence…** above the Stage to keep the result before closing the preview. This hands a local file out of the sandbox through an explicit user click.

To distribute the editor, choose **Publish → HTML** in the authoring app. Open the resulting HTML in its own window. To render the edited sequence, use the **MP4** or **WebM** buttons inside Cutroom. The authoring app’s regular Export MP4 command renders the flashERAS document timeline.

## 7. Cut the sample by hand

Use [Clockbloom.mp4](../../demos/cutroom/Clockbloom.mp4?raw=1), [Orbit.mp4](../../demos/cutroom/Orbit.mp4?raw=1) and [Springs.wav](../../demos/cutroom/Springs.wav?raw=1). The videos capture two flashERAS projects. The eight-second music bed was composed for the exercise.

1. **Import.** Open a fresh player and choose **+ Import** or drop files onto the Stage. Use **All**, **Video** and **Audio** to filter the bin. Select Clockbloom. Scrub beneath Source and press **I**, then **O**. Check the range. **Reset** restores the full source for this exercise.
2. **Assemble.** Drag Clockbloom to zero on V1 and Orbit to four seconds on V1. Leave **Snap** on to align the edges. Drag Springs to zero on A1. You should see two blue clips over a green waveform. The duration should read `00:00:08:00`.
3. **Mark.** Click the ruler at four seconds and press **M**. Use the small arrows beside **+ Marker** to jump between marks. Press **M** again at a mark to remove it.
4. **Practice trimming.** Pull the right edge of Orbit inward. Press **Z** to undo. Choose **Blade** and click two seconds into Clockbloom. Click **Ripple** to close the gap on V1. The marker and A1 stay in place. Undo twice and press **V**.
5. **Try an overlay.** Select Orbit, set a short Out point and drag it onto V2 above Clockbloom. Scrub the overlap. Program shows V2 while V1 continues beneath it. Undo the placement, then reset the Source range.
6. **Dissolve.** Select Orbit on V1 and click **Cut** once. Keep **12 frames**. Scrub across the marker or play from three seconds. The transition lasts 0.4 seconds. Repeated clicks cycle through Dissolve, Fade in, Wipe and Cut. The duration button cycles through 6, 12 and 24 frames.
7. **Mix.** Select Springs and enable **Audio fade**. Drag the A1 fader to 70%. Move the pan handle and return it to C. Toggle **M** and **S** to audition the mix. Leave both off for the exercise. Video clips with a decodable soundtrack play through their own V1 or V2 strip. Dragging such a file to A1 or A2 creates an audio-only region. Mute the original strip if you want to hear only the extracted copy.
8. **Save and verify.** Click **Save project**. Open the resulting `.cutroom` in a fresh player. Check for three clips, one marker, an eight-second duration and 70% on A1. Select Orbit to see the dissolve again.
9. **Deliver.** Choose 540p, 720p or 1080p beside the export buttons. Click **MP4** and wait for the result. Then click **WebM**. Keep the player visible while it records. Play both files outside Cutroom. Check the music, the cut at four seconds and the ending.

### Keyboard and mouse reference

| Action | Control |
| --- | --- |
| Play or pause Program | Space |
| Source play or pause | Triangle below Source |
| Step Program or Source | Left or Right, with Shift for Source |
| Jump to sequence edges | Home or End |
| Mark Source range and append to V1 or A1 | I, O, A |
| Select, blade, split at cursor, duplicate at track end | V, B, S, D |
| Move or trim | Drag the clip body or either edge |
| Delete or ripple on the same track | Delete or Shift + Delete |
| Undo or redo | Z or Y |
| Add or remove marker | M |
| Zoom and fit | +, −, F |
| Pan timeline or page through bin | Scroll over the corresponding panel |
| Cancel a render in the standalone editor | Escape |

Use **Lock** beside a track to protect clips from direct edits. **Loop** repeats playback. **Shortcuts** cycles through three help messages.

## 8. Save safely and understand the limits

- A portable project contains a four-byte, big-endian header length, a JSON manifest and the original file bytes in manifest order. Source marks, placement, transitions, markers, mixer settings, track locks and output resolution travel with it. Undo history and cursor position are session state. Save before opening a different project or closing Test Movie. There is no automatic save of a running edit.
- The editor supports up to 48 source files, 48 regions, four fixed tracks and 4,096 markers. It caps source media at 512 MiB total, decoded audio at 512 MiB total and sequence length at 24 hours. Audio is decoded in memory. Start with shorter clips on memory-constrained devices.
- Imports use the codecs available in the local host. Try H.264 MP4, VP8 WebM, WAV or MP3. If video appears without a waveform, the host did not decode an audio track. Import a separate WAV if needed. An invalid selection leaves the previous bin and sequence in place.
- The timeline uses a 30 fps time base. Export captures the composited canvas and stereo mix in real time. Heavy decode load or a background tab can drop frames. Run one export at a time. Cutroom reopens the recording to catch empty or short video before download. When the host exposes video frame callbacks, it also checks the picture timestamp near the end of clips lasting at least half a second. For sequences with sound up to 60 seconds and outputs up to 64 MiB, it also checks decoded audio length. These checks cannot detect every skipped frame. MP4 uses H.264/AAC and WebM uses VP8/Opus, preferring VP9/Opus at 1080p when the host supports it. Test a short sample on the intended device before a long render.
- Keep the editable project together with the output. Anyone receiving the project receives all imported originals, including unused footage.

## 9. Change it and prove it works

In a working copy of [Cutroom.as](Cutroom.as), find `function region` and change the default duration in the returned array from 12 to 24. The validator already accepts 24. Run `npm run demo:cutroom`, import the samples into a fresh player and make a new dissolve. It should last 0.8 seconds. Existing projects retain their stored durations. Restore 12 and rebuild before running the reference test.

```sh
npm run demo:cutroom
npm run test:cutroom
npm test
```

The [browser test](../../tests/browser/cutroom.js) compiles the example through Test Movie, checks a portable round trip, goes offline, performs the edit and verifies both exports. It also tries an invalid project and a canceled render. The test needs Chrome, FFmpeg and FFprobe on the development machine. The published player needs none of the command-line tools. Set `WEBKIT_BIN` to a compatible Playwright WebKit executable to repeat the browser test there. The [runtime tests](../../tests/media-deck.js) simulate unsupported media, timeouts, recorder failure and cleanup.
