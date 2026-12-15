# AS3 Studio local MVP

Run npm start at the repository root and open http://127.0.0.1:4174/ in Chrome. On this configured Mac, double-click Open AS3 Studio.command to start the local service and open a Chrome app window. Keep its Terminal window open. This is a local application with a browser shell. A standalone signed installer is pending.

## Create an animation

1. Choose New project. Set dimensions, background, frame count and fps in Properties.
2. Choose the square, drag on stage and give the layer a unique AS3 name. Use the arrow to drag existing objects. A faint eight-unit grid and snapping can be switched separately.
3. Choose the first cell and press Tween. Choose frame 24 on the same row, press Key F6 and change X. Scrub the cells or use Play. F7 creates a blank state. F5 inserts time after the current frame. F8 creates an independent library definition for the selected instance. Clicking a library entry places another linked copy.
4. For code, choose Actions, enter stop(); on frame 24 and Apply. Timeline playback deliberately ignores code. Test Movie compiles and executes AS3. Close the preview to return.
5. Save downloads an editable .as3studio JSON document. Open project reads it back. A single autosave is shared by projects in the same browser profile and origin. Save to disk before switching. Publish downloads a standalone HTML file with the same player and compiled code.

## Build an app

Welcome form uses frame labels as screens. On frame 1 the continueButton click handler reads firstName.text, writes greeting.text and navigates to complete. On frame 2 backButton returns to start. Edit names and text in Properties and the source in Actions. Update script references when renaming instances. New objects drawn on a later frame start hidden. Use blank keyframes on subsequent screens to hide earlier elements. Use the native button, input and text tools or [import a Figma selection](../figma/README.md).

Only run projects and scripts you trust. Test Movie uses a sandboxed iframe without same-origin privileges. This MVP does not guarantee recovery from runaway code, fully isolate compilation, or validate arbitrary files for hostile content. Published HTML executes code. Keep the server on loopback.
