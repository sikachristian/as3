# Compatibility profile 0.0.1

Verified here means observed for the stated operation on the Mac with Chrome 159.0.8154.59. No legacy reference traces, mobile, Safari, Firefox or Windows results yet. Tests are in tests/run.js and tests/browser/station.js. The [AS3 reference](https://airsdk.dev/reference/actionscript/3.0/overview.html), [MovieClip](https://airsdk.dev/reference/actionscript/3.0/flash/display/MovieClip.html), [Event](https://airsdk.dev/reference/actionscript/3.0/flash/events/Event.html) and PRD define targets. The station trace is an independent project expectation.

| Contract | Fixture and expectation | Status |
|---|---|---|
| Default package, imports, typed Main extends MovieClip, constructor, private callback, int field, arithmetic | Main.as increments ticks and moves signal.x by a three-pixel step modulo 24 | Verified subset |
| Frame-local functions, typed parameters, generated instance fields | start.as can resolve departButton and invoke the document method through a closure | Verified subset |
| stop, currentFrame, totalFrames | Root holds 1 while clocks advance. Final script stops at 288 | Verified behavior, read-only enforcement incomplete |
| gotoAndPlay(label), gotoAndStop(number) | Click jumps to departure at 25, train moves, keyboard replay restores 1 | Verified subset |
| play, numeric gotoAndPlay | Test seeks 287, resumes to 288. Unknown labels and recursive frame jumps throw | Partial, no cross-clip order claim |
| Event.ENTER_FRAME | After n updates east is 1+n%24, west is 1+(n+6)%24, hand is 1+n%12 | Verified for stable placements |
| MouseEvent.CLICK, addEventListener, removeEventListener | DOM button triggers AS3, removed callbacks stay removed during dispatch | Partial, target only, no capture, bubbling, priority or pointer coordinates |
| Stable placements, x/y, rotation, tracks | Clock hands rotate independently, train x increases and stage pixel matches | Partial, single track per child, fixed hierarchy, hidden clips still tick |
| External .as and frame diagnostics | Unknown call fails build and points to start.as line 2. Failed compile preserves dist | Partial, single Main.as, no general package graph or runtime source maps |
| Script timing | Attach named children after document constructor, run frame 1, dispatch enterFrame before advancing, jumps run scripts synchronously | Provisional order, no constructor child access, nested scripts rejected |
| Host lifecycle | Two players, separate state, pause, resume, resize, repeated destroy. Static and bundled on a subpath | Partial, no host on/off, fit modes, lag reporting or audio file import |
| AS3 types | int arithmetic exercised. uint overflow, casts, default coercion, Array, Vector, Date, Dictionary, interfaces, overrides, accessors, exceptions, dynamic access | Unverified, outside profile |
| App controls | examples/form compiled AS3 reads firstName.text, assigns greeting.text and jumps to a second label. Repeat after editing. | Verified .text binding only, no general TextField implementation |
| Audio | Station departure after click starts one 660 Hz oscillator. Pause, resume, mute and destroy exercise the audio graph. | Synthetic bell only. No Sound class or audio file import |
| Display APIs | Sprite, Stage, Graphics, Bitmap, Shape, SimpleButton states, display list edits, hit geometry, masks, linkage, transforms between spaces | Unsupported |
| Other playback | nextFrame, prevFrame, lifecycle events beyond enterFrame, keyboard AS3 events, timers, trace, sound, Graphic sync, shape tweens | Unsupported |
| Legacy platform | E4X, namespaces, runtime loading, binary SWCs, AIR, Stage3D, arbitrary networking, SWF import/export | Excluded |

The compiler accepts a constrained Main class shape and simple single-line frame imports. It rejects diagnostics, unknown linked dependencies and unsupported Language helpers. A general AS3 conformance validator is pending. Code outside the profile can still compile and behave differently, especially JS coercion and dynamic access. Block public publishing until unsupported semantics are diagnosed. The native button currently assumes a root placement. The inspector, placement library and root timeline are editable. Nested timeline editing, general Bézier paths, graphic sync and button states are pending.
