# Recover an older FLA

**flashERAS 1.0 RC · Build 1018**

Choose **Open project** and select a copy of the original FLA. Studio recognizes the compound document header used by older Flash releases. This recovery path is separate from the ZIP and folder XFL importer. It was tested on nine local binary documents with Flash 8, CS3 and CS4 record layouts. Neither the originals nor their assets are included in the repository.

1. Check the dimensions, frame rate and timeline length. Studio reads the authoring rectangle in twips. When it is unavailable, Studio tries the HTML publish settings and then defaults to 550 × 400.
2. Scrub through the timeline. Studio may start on a later exposure so that the first view has artwork. Open a synchronized layer symbol to inspect its shapes and placements. Check the first frame, transitions, mask boundaries and the final hold.
3. Choose **Save** to make an editable Studio project. Large drafts use IndexedDB when local storage fills up. A browser draft belongs to the current origin and can disappear when site data is cleared. Keep the original FLA and a separate project file.
4. Choose **Extract media** to download a ZIP. Inspect `recovery.json` for diagnostics and the mapping between assets and generated filenames. The report can include private source code. Review it before sharing.

## What to inspect

| Area | Recovered data | Known limits |
| --- | --- | --- |
| Drawing | Editable vector paths with straight and quadratic segments, fills, gradients, strokes and bitmap tiles | Contours are joined at twip precision. Stroke styles, gradient modes and complex blends can differ. |
| Library | Shared and unused symbols, blank clips, placement transforms, approximate bounds, names and layer flags | Some generated names are inferred. An empty placeholder can represent an absent library ID. Check unresolved placements in the report. |
| Animation | Frame durations, holds, labels, simple motion interpolation, nested graphic timing, masks and hidden layers | The reader handles one source page and up to 2,000 frames. It cannot reconstruct every easing curve, morph, rig, filter or camera effect. Large nested movies may be slow in Test Movie. |
| Text | Editable output fields and text content | The first run controls styling. Local fonts may change spacing. Links and script bindings stay inactive. |
| Images | Embedded JPEG, lossless ARGB and indexed images, including panoramic backgrounds up to 16,384 px on one side and 16,777,216 pixels overall | Compact libraries can require inferred media slot numbers. Check dimensions and registration. |
| Sound | Recognized 44.1 kHz 16-bit PCM streams retain sample bytes and mono or stereo channel order. WAV files include unplaced library sounds. | Recovered cues default to event playback. The report keeps overlapping cue references. Only one cue per timeline frame can play. Verify stream sync, envelopes and loops. |
| Video | Embedded VP6 packets are wrapped in a silent FLV with original timing. | Browsers need a conversion step for timeline playback. Other codecs and external links are outside this path. |
| Scripts | Original source is archived. Recognized AS1 and AS2 actions are copied to matching frames and instances for **Test Movie** and standalone HTML. | Inspect the linked count and review the [language limits](classic-actionscript.md) before testing. Ambiguous and unplaced records can remain inactive. |

The report counts decoded streams, unresolved references and detected omissions separately. A zero omission count cannot establish that every record type was recognized. An unresolved owner stream can also be included under `unresolved/` as raw bytes. Studio never downloads linked assets. The original FLA remains the source for anything the reader cannot decode.

## Put recovered VP6 footage on its timeline

With FFmpeg on the local PATH, run the following from the checkout. Supply a new output filename.

```sh
node tools/recover-video.js source.as3studio converted.as3studio
```

Open the converted file in Studio. The helper retains the original FLV and adds a video symbol made of lossless PNG frames at the document rate. It repeats held frames and restores recognized placements in their parent symbols. A symbol that was never on the main stage stays in the library. Conversion is bounded to 240 frames per clip, 32 million pixels in total and a 32 MiB encoded frame budget. It refuses to overwrite an existing output.

## Verification

Run `npm test` for synthetic archive, media, recovery and editor checks. Keep private FLA fixtures outside the repository. For a separate comparison, record the source hash before opening, export the media, compare PCM payloads and video packet timestamps, then reopen the saved project and compare the stage with the same fonts loaded. Compare original authoring behavior using the [Flash Professional CC 2015 checklist](flash-authoring.md).
