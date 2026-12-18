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

To repeat the audit, start Studio with an empty local archive, then run the two Lighthouse commands from another terminal. Repeat each command with a new output path to retain multiple reports.

```sh
AS3_ARCHIVE_DIR="$(mktemp -d)" npm start
```

```sh
npx --yes lighthouse@13.9.0 http://127.0.0.1:4174/ --chrome-flags=--headless --output-path=/tmp/studio-mobile.html
npx --yes lighthouse@13.9.0 http://127.0.0.1:4174/ --chrome-flags=--headless --preset=desktop --output-path=/tmp/studio-desktop.html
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

The two largest modules still coordinate multiple responsibilities. The next candidates are the 1,121-line inspector function and the 1,308-line player factory. Separate inspector sections by selected object type and isolate player lifecycle management before changing render scheduling. Profile real projects with long timelines and nested symbols before introducing more caching. The current stage recreates players during repaint, and a full structural edit still builds every frame for each visible track. Neither behavior is measured by the chooser score.
