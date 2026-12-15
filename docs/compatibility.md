# Compatibility profile 0.0.1

Verified here means observed for the stated operation on the Mac with Chrome 159.0.8154.59. No legacy reference traces, mobile, Safari, Firefox or Windows results yet. Tests are in tests/run.js and the tests/movieclip.js and tests/browser suites. The [AS3 reference](https://airsdk.dev/reference/actionscript/3.0/overview.html), [MovieClip](https://airsdk.dev/reference/actionscript/3.0/flash/display/MovieClip.html), [Event](https://airsdk.dev/reference/actionscript/3.0/flash/events/Event.html) and PRD define targets. The station trace is an independent project expectation.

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
| External .as and frame diagnostics | Unknown call fails build and points to start.as line 2. Failed compile preserves dist | Partial, single Main.as, no general package graph or runtime source maps |
| Script timing | Attach named children after document constructor, run frame 1, dispatch enterFrame before advancing, jumps run scripts synchronously | Provisional order, no constructor child access, nested actions use generated classes and local child bindings |
| Host lifecycle | Two players, separate state, pause, resume, resize, repeated destroy. Static and bundled on a subpath | Partial, no host on/off, fit modes, lag reporting or audio file import |
| AS3 types | int arithmetic exercised. uint overflow, casts, default coercion, Array, nonnumeric vectors, Date, Dictionary, interfaces, overrides, accessors, exceptions, dynamic access | Unverified, outside profile |
| App controls | examples/form compiled AS3 reads firstName.text, assigns greeting.text and jumps to a second label. Repeat after editing. | Text binding, change events, input selection and replacement, multiline and password modes. Rich text and embedded fonts pending |
| Audio | Station departure after click starts one 660 Hz oscillator. Pause, resume, mute and destroy exercise the audio graph. | WAV and MP3 import, gain, trim, repeat and Event, Start, Stop and Stream cues. Streaming uses decoded buffers. AS3 Sound and SoundChannel and progressive downloads remain pending |
| MovieClip | nextFrame, prevFrame, isPlaying, framesLoaded, currentLabels, currentLabel and currentFrameLabel | One timeline per definition. Labels are plain name and frame records |
| Symbols | Two independent scripted clocks with separate child states. Graphic follows parent in loop, once or single mode | Graphic scripts suppressed. Canvas frame picker with labels. AS3 class linkage supports vector MovieClip trees |
| Buttons | Fill, hover, active, invisible hit padding, enabled and cursor control | Authored controls use native DOM elements. Scripted SimpleButton supports four detached static canvas display trees with a separate hit state. Animated states and menu tracking pending |
| Display tree | Add, reparent, remove ranges, retrieve, reorder, swap, detect cycles, traverse parents and emit ADDED, REMOVED and descendant stage events. Ink constructs a Sprite of Shape children | Reentrant removal of the same child is rejected. The document root provides stage dimensions and events. No distinct Stage object. DOM controls overlay canvas |
| Numeric vectors | Typed int and Number literals compiled into drawPath commands. Numeric construction, indexed writes, fixed length checks and uint conversion have runtime tests. | Partial. No general object vectors or full Vector methods. |
| Binary data | ByteArray byte, short, int, float, double, Boolean, UTF-8 and bulk reads and writes with both byte orders. EOFError on short reads. | No AMF object encoding, compression or shared buffers. |
| Graphics | Solid fill, lineStyle, moveTo, lineTo, curveTo, cubicCurveTo, drawPath with evenOdd and nonZero winding, rect, round rect, circle, ellipse, clear | Canvas paths. Authoring supports linear and radial gradients. AS3 beginGradientFill supports linear and radial pad fills with RGB interpolation, gradient matrices and focal offsets. Bitmap fills and other spread modes pending |
| Images | PNG and JPEG library assets, repeated placements, embedded bytes and shape picking through alpha | PNG round trip tested. AS3 BitmapData editing is pending |
| Compositing | Normal, layer, add, multiply, screen, lighten, darken, difference, overlay and hardlight | Automated pixel checks cover add and multiply. DOM content bypasses canvas compositing |
| Coordinates and masking | Point conversion, nested rotated and mirrored picking, zero scale, hitTestPoint, animated sibling masks | Pixel path sampling. Bounding boxes approximate for composites. Masks cover vector artwork and filled paths. DOM elements remain unmasked |
| Keyboard and mouse | Enter submits Welcome, focus scopes keyboard events, pointer movement and mouse down, up and click target the frontmost visible artwork | Roll and over/out transitions, doubleClickEnabled and signed wheel steps supported. No IME conformance or mouse capture outside the player |
| Clock and debug | ENTER_FRAME, EXIT_FRAME, timer repeat, completion, reset, cancellation, getTimer and trace | Timers advance on browser animation frames, at most once per refresh. Player pause suspends timers. getTimer measures elapsed wall time since linking. Test Movie retains the last 32,000 trace characters |
| Scene navigation | Named scene ranges, label routing and scene-local frame numbers | Shared layers and globally unique labels |
| Shape and pose | Rectangle, ellipse and diamond morphs, draggable two-bone IK and FK with keyed angles, tapered smooth fills and vector or bitmap strip meshes | Arbitrary contour matching, longer chains, painted vertex weights and physics pending |
| Instance effects | Blur, shadow, glow and color adjustment | Ordered filter stacks, copy and paste, per-filter toggles and group controls. Bevel and gradient filters pending |
| Export | Standalone HTML, transparent sprite sheet, JSON frame map and PNG sequence | Raster output omits scripts, audio and native controls. Silent VP8 WebM export available in browsers with a VP8 WebCodecs encoder. Audio muxing pending |
| Other playback | Video and complete lifecycle order | Pending |
| Legacy platform | E4X, namespaces, runtime loading, binary SWCs, AIR, Stage3D, arbitrary networking | Excluded |
| SWF interchange | Bitmap-frame SWF 8 export and embedded image recovery from FWS and CWS | No original display list, vector, script or audio reconstruction. Experimental ZIP-based FLA and XFL support covers solid rectangle symbols and sampled transforms. Adobe interoperability remains open. |

The compiler accepts a constrained Main class shape and simple single-line frame imports. It rejects diagnostics, unknown linked dependencies and unsupported Language helpers. A general AS3 conformance validator is pending. Code outside the profile can still compile and behave differently, especially JS coercion and dynamic access. Block public publishing until unsupported semantics are diagnosed. The editor allows local publishing of trusted projects only.

## Verification boundaries

The [MovieClip API](https://airsdk.dev/reference/actionscript/3.0/flash/display/MovieClip.html), [symbol guide](https://helpx.adobe.com/animate/desktop/multimedia-and-video/symbols.html), [event model](https://airsdk.dev/reference/actionscript/3.0/flash/events/EventDispatcher.html) and [Timer API](https://airsdk.dev/reference/actionscript/3.0/flash/utils/Timer.html) inform the implementation. The [AS3 declarations](../packages/compiler/api/flash) list the compiler surface. Refer to [the editor guide](../apps/desktop/README.md) for authoring steps.

Automated coverage measures the instrumented JavaScript. It does not count the number of Flash features delivered or establish semantic parity. [Open feature work](features.md) includes CS6 workflows and later changes in CC and Animate.
