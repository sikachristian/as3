# Compatibility profile for flashERAS 1.0 RC

The 1.0 RC review closed 145 checklist entries, including [98 authoring scenarios](flash-authoring.md) and 47 feature reviews. Each records a tested subset or a support decision. We also reviewed 19 proposed features separately. The [release test run](verification.txt) passed on Chrome 159.0.8154.107. Adobe playback equivalence remains unverified.

[Binary FLA recovery](opening-fla.md) preserves supported text and media records. Build 1017 adds [AS1 and AS2 source support](classic-actionscript.md). Recognized classic actions can run in Test Movie and exported HTML. The source build adds project-local files, Flash 4 actions, AS2 class checks, text ranges, drawing, filters, MX controls and embedded video. [The classic guide](classic-actionscript.md#compatibility-by-feature) separates tested behavior from outstanding work. Unmatched records stay inactive. Some effects and media can be missing. The following historical AS3 checks cover a separate compiler path. The [legacy warning test](../tests/browser/binary-text.js) reopens a saved document without a structured import report and checks that the original warning is visible.

Verified here means observed for the stated operation on the Mac with Chrome 159.0.8154.59. Additional Playwright smoke tests are listed below. Native Safari, Windows, mobile and legacy runtime comparisons remain open. Tests are in tests/run.js and the tests/movieclip.js and tests/browser suites. The [AS3 reference](https://airsdk.dev/reference/actionscript/3.0/overview.html), [MovieClip](https://airsdk.dev/reference/actionscript/3.0/flash/display/MovieClip.html), [Event](https://airsdk.dev/reference/actionscript/3.0/flash/events/Event.html) define the reference targets. The station trace is an independent project expectation.

| Contract | Fixture and expectation | Status |
|---|---|---|
| Default package, imports, typed Main extends MovieClip, constructor, private callback, int field, arithmetic | Main.as increments ticks and moves signal.x by a three-pixel step modulo 24 | Verified subset |
| Frame-local functions, typed parameters, generated instance fields | start.as can resolve departButton and invoke the document method through a closure | Verified subset |
| stop, currentFrame, totalFrames | Root holds 1 while clocks advance. Final script stops at 288 | Verified behavior, read-only enforcement incomplete |
| gotoAndPlay(label), gotoAndStop(number) | Click jumps to departure at 25, train moves, keyboard replay restores 1 | Verified subset |
| play, numeric gotoAndPlay | Test seeks 287, resumes to 288. Unknown labels and recursive frame jumps throw | Partial, no cross-clip order claim |
| Event.ENTER_FRAME | After n updates east is 1+n%24, west is 1+(n+6)%24, hand is 1+n%12 | Verified for stable placements |
| MouseEvent.CLICK, addEventListener, removeEventListener | DOM button triggers AS3, removed callbacks stay removed during dispatch | Capture, target, bubbling, priority, removal, cancellation and propagation stops tested. No weak references |
| Stable placements, x/y, rotation, tracks | Clock hands rotate independently, train x increases and stage pixel matches | Partial, one legacy track per child, transform keys support multiple channels. Hidden clips still tick |
| External .as and frame diagnostics | Unknown call fails build and points to start.as line 2. Failed compile preserves dist | Default-package helper files, interface dispatch, override diagnostics and Debug Movie source maps. No general package graph |
| Script timing | Attach named children after document constructor, run frame 1, dispatch enterFrame before advancing, jumps run scripts synchronously | Provisional order, no constructor child access, nested actions use generated classes and local child bindings |
| Host lifecycle | Two players, separate state, pause, resume, resize, repeated destroy. Static and bundled on a subpath | Partial, no host on/off, fit modes, lag reporting |
| AS3 types | int arithmetic exercised. uint overflow, casts, default coercion, Array, Date, Dictionary, accessors, dynamic access | Unverified, outside profile |
| App controls | examples/form compiled AS3 reads firstName.text, assigns greeting.text and jumps to a second label. Repeat after editing. | Text binding, change events, input selection and replacement, multiline and password modes. Rich text and embedded fonts pending |
| Audio | Station departure after click starts one 660 Hz oscillator. Pause, resume, mute and destroy exercise the audio graph. | WAV and MP3 import, stereo envelopes, pan, gain, trim, repeat and Event, Start, Stop and Stream cues. Streaming uses decoded buffers. AS3 Sound and SoundChannel and progressive downloads remain pending |
| MovieClip | nextFrame, prevFrame, isPlaying, framesLoaded, currentLabels, currentLabel and currentFrameLabel | One timeline per definition. Labels are plain name and frame records |
| Symbols | Two independent scripted clocks with separate child states. Graphic follows parent in loop, once or single mode | Graphic scripts suppressed. Canvas frame picker with labels. AS3 class linkage supports vector MovieClip trees |
| Buttons | Fill, hover, active, invisible hit padding, enabled and cursor control | Authored controls use native DOM elements. Scripted SimpleButton supports four detached static canvas display trees with a separate hit state. Animated states and menu tracking pending |
| Display tree | Add, reparent, remove ranges, retrieve, reorder, swap, detect cycles, traverse parents and emit ADDED, REMOVED and descendant stage events. Ink constructs a Sprite of Shape children | Reentrant removal of the same child is rejected. The document root provides stage dimensions and events. No distinct Stage object. DOM controls overlay canvas |
| Typed vectors | Numeric and Boolean vectors, strings, wildcard, object and interface elements, nested vectors, typed slicing, filtering, mapping, splicing and comparator sorting | Subset. Some signatures are checked at runtime. Numeric sort options remain outside this profile. |
| Keyboard navigation | Tab and Shift+Tab across nested fields, buttons and ComboBox. AccessibilityProperties names, descriptions, silent nodes and tabChildren | Browser tree and keyboard behavior tested. No screen reader conformance claim |
| Binary data | ByteArray byte, short, int, float, double, Boolean, UTF-8 and bulk reads and writes with both byte orders. EOFError on short reads. | No AMF object encoding, compression or shared buffers. |
| Graphics | Solid fill, lineStyle, moveTo, lineTo, curveTo, cubicCurveTo, drawPath with evenOdd and nonZero winding, rect, round rect, circle, ellipse, clear | Canvas paths. Authoring supports linear and radial gradients. AS3 beginGradientFill supports linear and radial pad fills with RGB interpolation, gradient matrices and focal offsets. Bitmap fills and other spread modes pending |
| Images | PNG and JPEG library assets, repeated placements, embedded bytes and shape picking through alpha | PNG round trip tested. AS3 BitmapData editing is pending |
| Compositing | Normal, layer, add, multiply, screen, lighten, darken, difference, overlay and hardlight | Automated pixel checks cover add and multiply. DOM content bypasses canvas compositing |
| Coordinates and masking | Point conversion, nested rotated and mirrored picking, zero scale, hitTestPoint, animated sibling masks | Pixel path sampling. Bounding boxes approximate for composites. Masks cover vector artwork and filled paths. DOM elements remain unmasked |
| Keyboard and mouse | Enter submits Welcome, focus scopes keyboard events, pointer movement and mouse down, up and click target the frontmost visible artwork | Roll and over/out transitions, doubleClickEnabled and signed wheel steps supported. No IME conformance or mouse capture outside the player |
| Clock and debug | ENTER_FRAME, EXIT_FRAME, timer repeat, completion, reset, cancellation, getTimer and trace | Timers advance on browser animation frames, at most once per refresh. Player pause suspends timers. getTimer measures elapsed wall time since linking. Test Movie retains the last 32,000 trace characters |
| Scene navigation | Named scene ranges, label routing and scene-local frame numbers | Shared layers and globally unique labels |
| Perspective | Keyed X and Y rotation and Z position on a flat canvas layer, local or parent axes | Pre-projection clipping, flat picking and layer order. No depth buffer |
| Shape and pose | Rectangle, ellipse and diamond morphs, draggable two- or three-bone IK and FK with keyed angles, tapered smooth fills and vector or bitmap strip meshes | Arbitrary contour matching, longer chains, freehand vertex weights and general physics pending |
| Instance effects | Blur, shadow, glow, bevel, gradient glow, gradient bevel and color adjustment | Ordered filter stacks, copy and paste, per-filter toggles and group controls. Canvas relief uses an alpha mask. HTML controls approximate it with shadows |
| Export | Standalone HTML, transparent sprite sheet, JSON frame map and PNG sequence | Raster output omits scripts, audio and native controls. WebM uses VP8 and optional stereo Opus via WebCodecs. WAV exports 44.1 kHz stereo PCM. MP4 supports stereo AAC and transparent QuickTime supports PCM on the main timeline and in independent MovieClips |
| Video | Sampled video, Library-only placement, linked filenames, FLV navigation and event cues, editable instance markers, HTML playback controls and stereo soundtrack import | Local FFmpeg for FLV and audio. No remote streaming or FLVPlayback component |
| Components | ComboBox with DataProvider, keyboard and programmatic selection, focus and change events | No editable entry, custom skin or complete provider mutation events |
| Errors | Typed catch, propagation, finally and uncaught trace output | Tested with Error, EOFError, ArgumentError, RangeError and TypeError |
| Network | URLLoader text and binary responses, progress, cancellation, errors | Same-origin HTTP(S) GET in a hosted player. No redirects, credentials or cross-origin access. Standalone HTML and Test Movie restrict network use |
| Debugger | Browser breakpoints mapped to AS3 with local inspection, stepping and resume | Requires Chrome DevTools. No remote AIR debugger |
| Device simulation | Preview-only hardware key pairs, accelerometer and location updates, two-point spread | No native sensor polling or gesture recognition |
| Legacy platform | E4X, namespaces, runtime loading, binary SWCs, AIR, Stage3D, arbitrary networking | Excluded |
| SWF interchange | Local FWS and CWS playback, bitmap-frame SWF 8 export and embedded image recovery | The editable import cannot reconstruct the original display list, vectors, scripts or audio |
| XFL and FLA | ZIP and folder import, graphic playback modes, nested frames and labels, quadratic vectors, linear and radial gradients, solid and dashed strokes, dynamic text | Export covers rectangular symbols and sampled transforms only. [Classic binary recovery](binary-recovery.md) is partial. Full text runs and authored vector tween interpolation remain unsupported |

The compiler accepts a constrained Main class shape and simple single-line frame imports. It rejects diagnostics, unknown linked dependencies and unsupported Language helpers. A general AS3 conformance validator is pending. Code outside the profile can still compile and behave differently, especially JS coercion and dynamic access. Block public publishing until unsupported semantics are diagnosed. The editor allows local publishing of trusted projects only.

## Cross-browser smoke tests

On macOS, Playwright Firefox 157.0 and WebKit 27.2 opened a blank 800 × 440 project, drew a rectangle, saved it and reopened it. Each browser resaved an identical document. Test Movie compiled the frame script, cleared the old position and showed the expected fill at the new position.

Playwright Chromium Headless Shell 160.0.8195.19, Firefox 157.0 and WebKit 27.2 also ran the bundled Station and form examples from a local server and opened their exported HTML offline. Station advanced on Depart, stopped at frame 288 and replayed by keyboard. The form accepted a submission, preserved the name on edit and accepted a new name with Enter. The offline tests recorded no HTTP requests or page errors. These focused checks cover those scenarios only. WebKit here is the Playwright build.

## Verification boundaries

The [MovieClip API](https://airsdk.dev/reference/actionscript/3.0/flash/display/MovieClip.html), [symbol guide](https://helpx.adobe.com/animate/desktop/multimedia-and-video/symbols.html), [event model](https://airsdk.dev/reference/actionscript/3.0/flash/events/EventDispatcher.html) and [Timer API](https://airsdk.dev/reference/actionscript/3.0/flash/utils/Timer.html) inform the implementation. The [AS3 declarations](../packages/compiler/api/flash) list the compiler surface. Refer to [the editor guide](../apps/desktop/README.md) for authoring steps.

Automated coverage measures the instrumented JavaScript. It does not count the number of Flash features delivered or establish semantic parity. Open feature work includes CS6 workflows and later changes in CC and Animate.

## Publishing targets and CS6 compatibility

Use **Publish** for interactive browser playback. Keep the editable project and AS3 source alongside the exported HTML. Use **SWF bitmap frames** only when a silent sequence of raster images is sufficient.

### Timeline actions and CreateJS

The [CS6 release notes, PDF page 9](https://help.adobe.com/archive/en/flash/cs6/flash_reference.pdf#page=9) describe a Toolkit for CreateJS extension that exported stage and library assets to JavaScript, supported JavaScript timeline actions and generated an HTML preview. AS3 Studio uses Apache Royale to compile supported AS3 into a browser bundle with its own runtime. A separate CreateJS export produces a flattened stage sprite. It cannot import Toolkit projects or preserve the original library.

To check the distinction, open [Timing Lab](../examples/Timing%20Lab.as3studio), publish it and open the HTML offline in Chrome. The first frame stops the parent and installs three click listeners. The independent 48-frame dial continues turning. Click **Step parent +1** once. The looping and play-once dials advance, the single-frame dial stays on frame 10 and the console prints `Parent 2`. An offline Chrome check confirmed those changes in the rendered dial regions and the console. The exported page contained an inline JavaScript bundle with no CreateJS dependency. This check used AS3 Studio output only. See the [historical comparison](#historical-createjs-comparison).

For a CreateJS project, recreate the symbol timelines and translate the frame actions and document class to JavaScript. Replace AS3 imports, type annotations and `MouseEvent.CLICK` with JavaScript listener bindings and the `"click"` event. Preserve the parent receiver when calling `stop()` or advancing a frame, map named instances to the destination display list, and account for AS3’s one-based frame numbers when using zero-based timeline positions. Replace `trace` with a logging function. For this example, verify that stepping the parent leaves the independent child playing. The exported HTML is a playback artifact, so make these changes in the destination project.

### Historical CreateJS comparison

The [2013 CreateJS example instructions](https://github.com/CreateJS/sandbox/blob/6b2cee76c6690f0f51005c2eb724c5ce14271def/PlanetaryGary/Flash/README.md#L1-L4) identify the Flash Professional Toolkit as the exporter. In the [generated library](https://github.com/CreateJS/sandbox/blob/6b2cee76c6690f0f51005c2eb724c5ce14271def/PlanetaryGary/assets/PlanetaryGary_art.js#L2465-L2526), a MovieClip transforms five children separately. Its callback stops and caches the clip at zero-based frame 29. Another callback returns to a label at frame 23.

Studio's exported preview can translate a standalone root stop or play. A migration that needs the same independent playback must rebuild the five children, their transforms and the two callbacks, including the cache and label lookup. The stage sprite already contains the sampled appearance of those transforms. Applying them again would move the artwork twice. This comparison used source inspection and a separate offline Studio fixture. The original Toolkit project was never run.

### AIR deployment

[CS6 PDF pages 9–10](https://help.adobe.com/archive/en/flash/cs6/flash_reference.pdf#page=9) describe separate mobile deployment and rendering options. AS3 Studio targets web browsers. The following native workflows remain unsupported.

| CS6 option | What this means for an AS3 Studio project |
| --- | --- |
| Network selection and wireless iOS debugging | CS6 could embed the selected interface’s host IP in a debug package. A reachable host with a listening debugger should allow a session. An unreachable host should fail to connect. AS3 Studio has no AIR debug package or device debugger, so neither host case has been exercised. Local browser debugging cannot verify either result. See the [AIR connection requirements](https://help.adobe.com/en_US/air/build/air_buildingapps.pdf#page=106). |
| Captive runtime | The HTML includes the Studio player code and requires a browser. It cannot embed the AIR runtime, sign an installer or generate an IPA or APK. |
| Native extensions | The publisher cannot package ANE files or resolve their platform libraries and [extension identifiers](https://help.adobe.com/en_US/air/extensions/air_extensions.pdf#page=18). Replace each dependency with a supported browser implementation before publishing. |
| Direct rendering | The publisher generates no AIR descriptor with `renderMode` set to `direct`. Canvas playback does not provide the AIR Stage3D or StageVideo contract. |

### SWF and Flash Player

The [CS6 publishing options, PDF pages 9–10](https://help.adobe.com/archive/en/flash/cs6/flash_reference.pdf#page=9) distinguish file compression, HTML wrapper settings and the Help menu download command.

- **Compression.** Export writes uncompressed SWF 8 (`FWS`). Import extracts supported DefineBitsJPEG2 images from `FWS` and deflate-compressed `CWS`. LZMA (`ZWS`) remains unsupported in both directions. A 12-frame, 80 × 40 test verified the header, bitmap placement and frame order with [the SWF reader test](../tests/swf.js), recovered 12 images from each supported encoding and rejected a `ZWS` signature. See the [SWF 19 header format](https://open-flash.github.io/mirrors/swf-spec-19.pdf#page=27). Imported images cannot restore original vector objects, scripts, sound or display-list timing.
- **Direct window mode.** The browser publisher generates no Flash Player plug-in wrapper. It omits the historical `wmode=direct` setting for Stage3D content. This setting was separate from AIR’s descriptor option.
- **Player download.** The Help menu omits the historical Flash Player installer shortcut. Interactive HTML runs in a browser without a Flash plug-in. The SWF importer reads image records without executing legacy code.
- **Local playback in the source build.** Use **Projects → Play SWF** for a separate, isolated Ruffle session. The [playback tests](../tests/browser/swf-preview.js) check ActionScript bytecode traces from generated Flash 5 and 8 movies, the transport controls and cleanup. Browser audio policies still apply. External assets, browser scripting, ZWS and editable bytecode import are outside this workflow.

### Export a CreateJS stage sprite

In the document inspector, choose **Export → CreateJS stage sprite** and unzip the archive. Open `index.html` locally for an offline Canvas preview. The archive includes [EaselJS](https://createjs.com/docs/easeljs/classes/SpriteSheet.html) 1.0.2 and its [MIT license](https://github.com/CreateJS/EaselJS/blob/master/LICENSE.txt). Keep the supplied license and runtime notice with redistributions.

To reuse the animated stage, load `easeljs.min.js` and `library.js` in order, keep `sheet.png` beside the HTML, then add a sprite to an existing EaselJS stage.

```js
AS3Library.ready.then(() => {
  const sprite = AS3Library.createSprite();
  stage.addChild(sprite);
  sprite.gotoAndPlay(0);
  createjs.Ticker.on("tick", stage);
});
```

The sprite factory returns independent playback instances. The sheet flattens all visible artwork into transparent stage-sized frames. It cannot preserve vector editing, separate named children, independent timelines, audio, button behavior or input fields. The stage background is applied separately in the preview. Use **Publish** for supported interactive AS3 projects.

`translation.json` reports the one-based root frame numbers requiring manual translation. The sample `preview.js` handles a standalone `stop()` or `play()` on a root frame. Rewrite other actions, event handlers, nested scripts and document classes in JavaScript. The standalone sprite has no frame actions. The export excludes AS3 source. [The browser check](../tests/browser/createjs.js) opens an exported nested animation offline, compares pixels at frames 1 and 2, verifies pause, resume and wraparound, and checks that a second sprite can seek independently. See the [historical comparison](#historical-createjs-comparison).
