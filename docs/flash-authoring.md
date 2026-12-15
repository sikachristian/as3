# Flash Professional CC 2015 authoring acceptance checklist

This is a test plan for the final Flash-branded generation. Adobe dates the change to Animate to February 2016 in its [product FAQ](https://www.adobe.com/products/flash/faq.html) and [release announcement](https://blog.adobe.com/en/publish/2015/11/30/welcome-adobe-animate-cc-a-new-era-for-flash-professional). Keep CS6 results separate. Features introduced with the renamed application are outside this comparison.

Page numbers below refer to the printed pages of [Adobe Flash Professional CC Help, June 12, 2015](https://helpx.adobe.com/pdf/flash_reference.pdf#page=7). Adobe may redirect this URL to newer documentation. Check the edition and footer before using a downloaded copy. The manual includes older tutorials and deprecated material. A section heading alone does not establish that a command shipped in 2015.

[Studio regression tests by feature](#authoring-regression-evidence)

## How to run the comparison

Use original test art and local media. Make matching 640 × 360 documents at 24 fps with 96 frames, two scenes and a nested eight-frame graphic. Use separate copies for ActionScript 3, HTML5 Canvas and WebGL where applicable. For timing tests, generate a four-second clip with a visible frame counter and a short audio click on each second. Include a second clip at 30 fps and a stereo recording with distinguishable left and right signals.

Every box starts open. For each case, record the reference build, OS, target, commands, expected and observed behavior, saved project, and evidence. Compare editable state, undo and redo, reopen, scrub, Test Movie and published playback where relevant. Use the same fonts, zoom and display scale for stills. Record frame numbers and audio offsets for timing discrepancies. Mark unsupported reference combinations separately and keep unverified cases open. These are proposed checks, not claims about current Studio support.

## Stage, workspace and project durability

[Manual pp. 5, 7–8, 111–121, 127–135, 149–158](https://helpx.adobe.com/pdf/flash_reference.pdf#page=116)

- [ ] **W01** Start from a template and a blank document. Change dimensions, frame rate and background. Save a copy and verify that the two documents can diverge independently.
- [ ] **W02** Zoom into a small corner, pan, fit the Stage, reveal offstage content and return to actual size. Check pointer-to-art alignment and confirm no transforms changed.
- [ ] **W03** Set ruler units, drag guides, lock them and toggle grid visibility independently of snapping. Compare snap thresholds at two zoom levels.
- [ ] **W04** Dock, collapse, group and lock panels. Switch workspaces, restore the saved layout and verify that Properties follows the active selection.
- [ ] **W05** Run a sequence of drawing, timeline and library edits. Step backward and forward through History. Repeat an eligible operation and verify its selection scope.
- [ ] **W06** Search for a color, font and text string within one scene and across the document. Replace selected matches and confirm unrelated nested art survives.
- [ ] **W07** Save changes, leave the project idle and edit again. In a disposable copy, simulate a failed save, recover the latest changed document and verify successful saving clears stale recovery data.

## Drawing and path editing

[Manual pp. 4, 219–221, 269–280, 303–314, 317, 335–344](https://helpx.adobe.com/pdf/flash_reference.pdf#page=274)

- [ ] **D01** Overlap equal fills, then different fills, in Merge Drawing mode. Lift the top region and compare the remaining contours, holes and split strokes with the reference.
- [ ] **D02** Repeat with Object Drawing enabled. Move each object without changing the other, enter isolation, edit one contour, then break it apart and repeat the overlap.
- [ ] **D03** Draw lines at constrained angles, centered circles and squares, a rounded rectangle, a polygon and a star. Compare preview, final bounds and retained settings.
- [ ] **D04** Change separate corner radii on a rectangle primitive. Edit inner radius, start angle, end angle and closure on an oval primitive. Reset both before conversion to paths.
- [ ] **D05** Draw the same uneven line with Pencil smoothing, straightening and ink options. Compare corner retention, closure and point counts.
- [ ] **D06** Create an open Pen path using straight and curved segments. Continue it later, close it, split tangent handles, convert corners and insert and remove anchor points.
- [ ] **D07** Pull an edge with Selection, drag a shared vertex, then reshape one handle with Subselection. Compare adjacent fills and continuity on both sides.
- [ ] **D08** Trace the same stroke at 50%, 100% and 400% with brush zoom scaling enabled and disabled. Measure width in document coordinates and compare the cursor preview.
- [ ] **D09** Save, rename, reuse and remove a custom brush with a noncircular tip and rotation. For a supported pen, vary pressure and tilt. Record hardware limitations separately.
- [ ] **D10** Paint across a fill, line and empty area using each paint mode. Repeat with a selected region and with a stroke beginning inside a closed outline.
- [ ] **D11** Erase through nested fills, strokes and empty space using each eraser mode. Remove a single enclosed region with the Faucet and verify neighboring edges.
- [ ] **D12** Test gap closing at several opening widths with Paint Bucket. Recolor the outline with Ink Bottle and sample stroke, fill and gradient independently with Eyedropper.
- [ ] **D13** Apply Smooth, Straighten and Optimize to copies of one detailed curve. Compare point reduction, closed paths, corners and undo fidelity.
- [ ] **D14** Repeat a freehand outline with different drawing preferences. Record recognition of lines, corners and shapes, endpoint joining and selection tolerance.

## Color, compositing and transforms

[Manual pp. 142–143, 147–148, 259–263, 291–297, 299–300, 318–328, 338–344](https://helpx.adobe.com/pdf/flash_reference.pdf#page=343)

- [ ] **C01** Set a numeric fill, transparent stroke and saved swatch. Swap colors, restore defaults, duplicate and delete swatches, and reopen a second document to check palette scope.
- [ ] **C02** Build linear and radial gradients with partially transparent stops. Add, move and remove stops, shift the focal point, rotate and resize the gradient independently of the contour.
- [ ] **C03** Use a tiled bitmap fill inside a clipped region. Scale, skew and rotate the fill, then move its containing shape and inspect seams at high zoom.
- [ ] **C04** Change stroke width, cap, join, miter limit and scale mode. Compare sharp corners after nonuniform resizing. Convert a stroke to a fill and inspect both edges.
- [ ] **C05** Apply a variable-width profile to a curved stroke. Move, duplicate and delete width controls and inspect the end caps when the path direction reverses.
- [ ] **C06** Select by marquee, lasso and polygon, group nested objects and change stacking order. Enter and exit a group, distribute objects and align against both selection and Stage.
- [ ] **C07** Move the pivot, rotate, skew, flip, scale and reset. Compare numeric transform fields with handle movement. Distort a raw shape and inspect its envelope after commit.
- [ ] **C08** Compare Union, Intersect, Punch and Crop on overlapping drawing objects with a hole. Inspect which operand survives and whether the resulting outline is editable.
- [ ] **C09** Apply tint, brightness, alpha and advanced channel adjustments to separate instances. Test overlapping blend modes over transparent and solid backgrounds.
- [ ] **C10** Stack shadow, blur, glow, bevel and color adjustments. Reorder, disable, copy and remove effects. Check edge padding and whether cached instances refresh after edits.
- [ ] **C11** On a supported movie clip, rotate and translate along three axes. Compare local and global axes, pivot, perspective and vanishing point when nested and animated.

## Artwork, text, symbols and interchange

[Manual pp. 226–229, 264–268, 281–290, 315–316, 318–320, 329–334, 362–380](https://helpx.adobe.com/pdf/flash_reference.pdf#page=269)

- [ ] **L01** Import a transparent PNG, a JPEG and a numbered image sequence. Compare library assets, frame ordering, missing numbers, pixel dimensions, smoothing and compression.
- [ ] **L02** Break apart a bitmap and select a color range. Trace a second copy at two detail settings. Verify the traced result contains editable contours and holes.
- [ ] **L03** Import a layered PSD with masks, transparency, text and effects. Compare selective layer import, flattening and editable options against a composite rendered by the source application.
- [ ] **L04** Import layered Illustrator artwork containing clipping paths, gradients and live text. Compare registration, editable paths, layer-to-frame mapping and fallback rasterization.
- [ ] **L05** Create static, dynamic and input text. Mix fonts, spacing, alignment and multiline layout. Test rotated text, missing fonts, embedded glyph subsets and a character outside the subset.
- [ ] **L06** Break a word into characters and then outlines. Inspect counters and kerning. Verify the original editable text remains intact in a duplicate symbol.
- [ ] **L07** Create folders and duplicate names in the Library. Sort, preview, rename, replace, update and delete assets. Check references across scenes and nested symbols after every operation.
- [ ] **L08** Convert a selection to each symbol type using multiple registration positions. Duplicate an instance, duplicate its definition and swap symbols. Compare shared edits with instance-only overrides.
- [ ] **L09** Edit a nested symbol in place and in isolation. Follow the breadcrumb path back to the root. Compare parent transforms, playhead restoration and the visibility of surrounding art.
- [ ] **L10** Set a graphic to loop, play once and hold one frame with different starting offsets. Compare parent seeks with independent movie clip playback in Test Movie.
- [ ] **L11** Give a button distinct Up, Over, Down and Hit artwork. Check a hit region extending outside the visible art, rollover, drag-out, release and disabled preview.
- [ ] **L12** Configure nine-slice scaling on a bordered panel. Compare corners, edges and center at several aspect ratios. Repeat after swapping the library item.
- [ ] **L13** Copy a shared asset between projects. Resolve a naming collision, update the source, then test the destination with the source unavailable.
- [ ] **L14** Export a frame as SVG with a gradient, mask, bitmap and text. Open it independently and inspect view bounds, clipping, external dependencies and editable path structure.

## Timeline, scenes and frame animation

[Manual pp. 122–126, 136–141, 214–218, 222–225, 229–230, 236–237](https://helpx.adobe.com/pdf/flash_reference.pdf#page=219)

- [ ] **T01** Build a folder with three art layers and one guide. Reorder, collapse, lock, hide and outline them individually and as a group. Compare editor visibility with published content.
- [ ] **T02** Extend a held drawing, insert a copied keyframe and then a blank keyframe. Compare clearing a key with removing its frames. Check the previous exposure and downstream timing.
- [ ] **T03** Move and copy a rectangle of frames across multiple layers, including a locked layer. Paste over occupied cells, reverse the sequence and compare unaffected layers.
- [ ] **T04** Draw a short cycle frame by frame. Set onion-skin limits, move the playhead with fixed and sliding ranges, compare outlines with full art and edit multiple frames together.
- [ ] **T05** Scrub through blank cells, step in both directions and loop a selected interval. Check first and final frames, playback speed and whether the range survives a timeline switch.
- [ ] **T06** Attach labels and comments on adjacent layers. Move frames, duplicate a scene and reorder scenes. Compare jumps to named frames with sequential playback through the boundary.
- [ ] **T07** Mask two layers with one animated silhouette. Lock for preview, unlock to edit, detach one layer and compare the edge of the mask in the editor and exported output.
- [ ] **T08** Distribute several objects to layers, then build successive exposures from the selection. Check object order, names, registration and frame count after reopening.

## Tweens, guides, curves and rigging

[Manual pp. 1–2, 5, 161–213](https://helpx.adobe.com/pdf/flash_reference.pdf#page=166)

- [ ] **A01** Apply a classic tween between matching instances with scale, rotation and color changes. Inspect intermediate values, specified turns and behavior with a missing or incompatible endpoint.
- [ ] **A02** Attach a classic tween to a curved guide with snapped endpoints. Toggle path orientation, move one anchor and detach the guide. Check that the guide itself stays out of the movie.
- [ ] **A03** Vary a guide’s width and color along its length. Compare resulting size and color changes to constant-width and solid-color controls.
- [ ] **A04** Add a custom classic ease to one property and then to all properties. Sample the first, quarter, middle and final positions to distinguish ease from duration changes.
- [ ] **A05** Create a motion tween from raw artwork and from an existing symbol. Inspect automatic conversion, target selection and how the editor handles multiple selected objects.
- [ ] **A06** Key horizontal position, vertical position, rotation and opacity on different frames. Remove a single property key and verify interpolation of unrelated properties is unchanged.
- [ ] **A07** Edit a motion path with handles, replace it with a copied path, reverse it and compare path orientation and spacing with fixed and roving keys.
- [ ] **A08** Stretch, split, join and reverse motion spans. Copy motion to a second object at a different origin. Inspect key timing, offsets, color effects and endpoint continuity.
- [ ] **A09** Apply a motion preset to a second target and save a custom preset. Reload it in a new document and verify the destination object retains its identity.
- [ ] **A10** In Motion Editor, isolate a curve, add points, change tangent handles and apply easing. Compare graph values to the Stage at the same playhead positions.
- [ ] **A11** Copy a curve spanning 10–40 to a property spanning 100–200. Test ordinary paste and fit-to-range paste separately. Check absolute values versus rescaled values and the time axis.
- [ ] **A12** Shape-tween two asymmetric silhouettes. Compare angular and distributed interpolation, then add matching shape hints in contour order and check the middle frame for unwanted twists.
- [ ] **A13** Tween a fill with a hole, a stroke and a gradient. Reverse endpoint winding and remove one hint. Compare invalid tween feedback when the endpoint is grouped art.
- [ ] **A14** Rig three symbol instances into a jointed arm. Move the tip, reposition the root and add a branch. Verify joint hierarchy, armature layer creation and undo.
- [ ] **A15** Rig one continuous filled shape and adjust which bones influence nearby vertices. Compare deformation at both ends of the bend and check for detached contours.
- [ ] **A16** Lock, release and limit rotation and translation using onstage controls. Drag beyond each limit and compare actual joint values with Properties. Repeat after reopening.
- [ ] **A17** Insert poses at frames 1, 25 and 49. Retime the middle pose and vary spring and damping settings. Compare tip position and settling time during preview and playback.
- [ ] **A18** On a supported target, compare a posed armature with one controlled interactively in the movie. Verify that unsupported combinations produce clear feedback and preserve the source rig.

## Sound authoring, synchronization and export

[Manual pp. 5, 252–258, 391–393](https://helpx.adobe.com/pdf/flash_reference.pdf#page=257)

- [ ] **S01** Import a stereo WAV and MP3 into the Library, onto the Stage and by dropping onto a layer. Compare active frame, waveform, library reuse, duration and invalid-file handling.
- [ ] **S02** Assign a sound with Event synchronization. Set another sound on a fresh keyframe and check the remembered mode. Repeat with Stream and compare the resulting exposure lengths.
- [ ] **S03** Trigger Event twice before the first copy ends. Repeat with Start and then Stop. Compare overlapping voices, the sound being stopped and unrelated simultaneous sounds.
- [ ] **S04** Place a Stream click track beneath numbered frames. Scrub forward and backward, pause, seek, resume and loop. Check that playback follows the timeline even after a slow frame.
- [ ] **S05** Split the stream at frame 25, move the second segment to frame 49 and inspect the gap. Verify the first resumed sample follows the cut without replaying the beginning.
- [ ] **S06** Trim a sound using in and out points. Set a finite repeat count, then continuous looping. Check boundary samples and how a short exposure affects each sync mode.
- [ ] **S07** Apply fade-in, fade-out and channel effects. Edit left and right envelope points independently. Compare channel peaks at the beginning, midpoint and end of each segment.
- [ ] **S08** Attach sounds to button states. Exercise repeated rollover, press, drag-out and release while background audio plays. Verify the correct state triggers and no stray duplicate starts.
- [ ] **S09** Remove an assignment without deleting its library asset, replace the source and reopen. Check all remaining placements, trim points, envelopes and use counts.
- [ ] **S10** Compare individual asset compression with document-wide stream and event settings. Inspect output duration, channels, sample rate, file size, clipping and the timing of the last click.

## Video import, preview and delivery

[Manual pp. 2–3, 240–251, 381–384, 394, 419–424](https://helpx.adobe.com/pdf/flash_reference.pdf#page=246)

- [ ] **V01** Import the numbered H.264 clip as a timeline reference. Test library-only import and immediate placement. Scrub to frames 1, 24, 25 and 96 and compare visible counters.
- [ ] **V02** Repeat with audio included and excluded. Scrub across click boundaries and play the timeline with Enter. Compare the 30 fps source against the 24 fps document and measure drift.
- [ ] **V03** Trace two poses over the reference. Publish the movie and inspect both image and audio tracks. The traced animation should remain while the H.264 guide and its sound stay out of the deliverable.
- [ ] **V04** Import a compatible embedded FLV and compare it with the H.264 reference. Inspect timeline extension, scaling, clipping, project size and frame visibility in the supported published target.
- [ ] **V05** Place external video in a playback component. Change dimensions, skin, autoplay and control visibility. Test delayed loading, pause, seek, replay and end-of-media behavior using local test media.
- [ ] **V06** Add timed cue points to a test video and inspect embedded markers. Check names, times and callback order during playback, seeks across cues and replay from the beginning.
- [ ] **V07** Move the local media folder after saving. Open offline, locate the missing source, relink a replacement and verify placement, trim and cue timing. Check behavior with a shorter replacement.
- [ ] **V08** Import a damaged file and a valid file with an unavailable codec. Record diagnostic details and verify the document remains editable without losing the prior video.
- [ ] **V09** Export a movie with nested animation, transparency and a stereo track. Compare frame count, dimensions, first and last frames, alpha and click synchronization in an independent decoder.
- [ ] **V10** Compare timeline-end export with a fixed-duration export using a looping movie clip and a stop frame. Record how the reference handles nested playback and any external encoder dependency.

## Delivery across formats

[Manual pp. 3–4, 7, 27–40, 150–151, 385–394](https://helpx.adobe.com/pdf/flash_reference.pdf#page=34)

- [ ] **P01** Convert a copy of the animation to Canvas and WebGL. Compare editable timelines, names, unsupported effects, warnings and the original file before and after conversion.
- [ ] **P02** Generate a sprite sheet from a symbol with empty frames, repeated poses and an off-center pivot. Reconstruct the cycle from its metadata and inspect trimming, padding and registration.
- [ ] **P03** Publish Canvas with bitmap packing enabled and disabled. Set a small atlas limit, inspect generated images and compare frame edges, loading and filenames on repeat publication.
- [ ] **P04** Export still images and a numbered sequence with transparent regions and hidden layers. Compare alpha, color, crop, frame order and output count after independent reimport.
- [ ] **P05** Compare Test Movie with the exported SWF, Canvas and WebGL versions where supported. Inspect nested timing, guide omission, masks, buttons and sound. Record any target-specific fallback.
- [ ] **P06** Move each self-contained output to a clean folder, disable external access and replay. Inspect missing dependencies, bundled libraries and asset paths. Document required external services separately.

## Authoring regression evidence

The IDs below refer to the test plan above. They locate related Studio tests. A green test establishes the listed Studio behavior. Each comparison against an Adobe build still needs a recorded reference version and matching project. Features from later Flash releases and Studio-specific exports are included here to keep the distinction visible.

| Cases | Studio checks | Comparison still needed |
|---|---|---|
| W03, W05–06 | [Rulers and guides](../tests/browser/ruler-guides.js), [History](../tests/browser/history.js), [Find and replace](../tests/browser/find-replace.js) | Gesture coverage, recorded commands and scene boundaries |
| D01–07 | [Merge Drawing](../tests/browser/merge-drawing.js), [Pen joins](../tests/browser/pen-join.js), [edge and vertex drags](../tests/browser/pull-path.js) | Mixed fills, cutout ovals and tolerance at different zoom levels |
| D08–14 | [Brush](../tests/browser/brush.js), [eraser](../tests/browser/eraser.js), [paint and gap handling](../tests/browser/paint-tools.js), [recognition](../tests/browser/recognition.js) | Physical pen pressure and tilt, brush footprints and shape recognition thresholds |
| C01–05 | [Swatches](../tests/browser/swatches.js), [gradient stops](../tests/browser/gradient-stops.js), [bitmap fill](../tests/browser/bitmap-fill.js), [stroke widths](../tests/browser/width-tool.js) | Gradient interpolation and asymmetric widths |
| C06–08 | [Selection](../tests/browser/stage-selection.js), [Free Transform](../tests/browser/free-transform.js), [envelope](../tests/browser/shape-envelope.js), [boolean operations](../tests/browser/booleans.js) | Deformation of compound objects, gradients and bitmap fills |
| C09–11 | [Tint](../tests/browser/tint.js), [relief filters](../tests/browser/bevel.js), [projected layers](../tests/browser/perspective.js) | Filter pixels, global camera and projected hit testing |
| L01–06 | [Image sequences](../tests/browser/image-sequence.js), [bitmap tracing](../tests/browser/trace-bitmap.js), [PSD](../tests/browser/psd.js), [SVG](../tests/browser/svg-import.js), [outlines](../tests/browser/text-outlines.js) | Native Illustrator import, Photoshop effects and font substitution |
| L07–14 | [Organizer](../tests/browser/library-organizer.js), [symbols](../tests/browser/symbols.js), [nine-slice](../tests/browser/nine-slice.js), [transfer](../tests/browser/library-transfer.js), [SVG export](../tests/browser/svg-export.js) | External library updates and format-specific loss |
| T01–08 | [Frame ranges](../tests/browser/ranges.js), [onion skin](../tests/browser/onion-layers.js), [annotations](../tests/browser/frame-markers.js), [scene order](../tests/browser/scene-order.js), [exposures](../tests/browser/exposures.js) | Long timelines, masking across nested folders and cue continuity at scene cuts |
| A01–11 | [Guide styling](../tests/browser/guide-style.js), [roving](../tests/browser/roving.js), [property curves](../tests/browser/multi-ease.js), [motion transfer](../tests/browser/motion-plus.js), [drawing keys](../tests/browser/drawing-keys.js) | Arc-length sampling, motion origin and curve handles at matching subframes |
| A12–18 | [Shape hints](../tests/browser/hints.js), [shape interpolation](../tests/browser/shape-more.js), [Bone tool](../tests/browser/bone-tool.js), [branches](../tests/browser/armature-branches.js), [pose timing](../tests/browser/pose-timing.js) | Native IK constraints, spring response and arbitrary mesh weights |
| S01–10 | [Sound layers](../tests/browser/sound-layers.js), [scrub](../tests/browser/scrub-sound.js), [envelopes](../tests/browser/envelope.js), [button states](../tests/browser/button-sounds.js), [compression](../tests/browser/publish-audio.js) | Latency on physical hardware, sample alignment after MP3 compression and repeated seeks |
| V01–10 | [Controls](../tests/browser/video-controls.js), [cue points](../tests/browser/video-cues.js), [trims](../tests/browser/video-trim.js), [range](../tests/browser/movie-range.js), [stereo WebM](../tests/browser/webm-audio.js) | Legacy component behavior, linked media and script-driven stopping |
| P01–06 | [Sprite sheets](../tests/browser/sprites.js), [CreateJS](../tests/browser/createjs.js), [GIF](../tests/browser/gif.js), [WAV](../tests/browser/wav-export.js) | Target-specific interactivity, original SWF display lists and WebGL publishing |

## Compare rendered movies

Render the same original project in the reference application and Studio. Match frame range, dimensions, frame rate, audio sample rate, channel layout, background and alpha settings. Prefer lossless video with PCM audio to keep encoding differences out of the comparison. Run the following command from the repository root with FFmpeg and ffprobe installed.

```sh
node tools/compare-movies.js reference.mov studio.mov
```

The JSON report compares the first video stream and first audio stream. Pixel checks use decoded eight-bit RGBA frames. Timing checks use presentation timestamps and frame durations from ffprobe. Audio checks compare decoded floating-point PCM and timestamps in blocks of 1,024 samples per channel. Ranges are inclusive and start at 1. The command exits with 0 for a match, 1 for differences and 2 if comparison fails.

Record the application version, export settings, operating system and report with each case. Lossy encoding, channel conversions, fonts, alpha and color management can all cause differences. An exact match establishes agreement for those rendered frames and samples only. Verify layer structure, editing, scripts and interactions separately.
