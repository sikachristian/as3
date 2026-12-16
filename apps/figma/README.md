# Figma UI kits

**AS3 Studio 1.0 RC**

Use a Figma design you own or may export. In Figma desktop, open Plugins → Development → Import plugin from manifest and select this directory's manifest.json. If Figma requires an assigned plugin ID, create a new local development plugin and use its generated ID in this manifest. Select the individual frames, components, instances or variant sets to include. Run AS3 Studio · Export selection. Download the JSON.

In an open Studio document choose Import Figma and select that JSON. The same command accepts a Figma REST file or nodes response. A sample lives in tests/fixtures/kit.json. The importer does not require an access token or a file upload to a hosted service.

Click a library entry to place its parts as separate editable layers at their relative positions. Entries named Button, Input or TextField (including names like Button / Primary) get an additional native control. Choose the entry marked “control” to use it. Set an AS3 instance name in Properties, then reference it in Actions. The Welcome form demonstrates the event and text APIs.

The timeline shows the front layer first and retains nested group names. A frame matching the stage dimensions starts at the stage origin. Imported text and shapes share the same stacking order, including reversed Auto Layout stacks. Reimport the original JSON to restore names and folders missing from older imports.

Enable **Place kit as MovieClip** before choosing an imported item marked + to wrap all its parts in a shared symbol. Click it again for another instance. Edit symbol opens the internal layers. The original entry remains available for separate layer placement when the option is off. Break apart expands eligible single-frame clips back into their parts. It leaves the shared definition in the library. Update AS3 references to the removed wrapper name.

Supported subset includes solid rectangles, rounded corners, ellipses, plain text, component groups and variant sets. This captures layout at one size with system fonts. Auto Layout rules, constraints, variables, font files, rich spans, blend modes, interactions and clipping are not transferred. DOM controls render above canvas art. Inspect the footer for detected paint, effect, stroke and node warnings. Native .fig binaries and Figma URLs are not accepted. Large documents should be imported as selected components. Project compile input is limited to 4 MiB.
