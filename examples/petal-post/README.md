# Petal Post

[Play offline](../../demos/Petal-Post.html?raw=1) · [Download the editable movie](../Petal%20Post.as3studio)

Briar carries one last letter through five gardens in the clouds. Each garden ends with a guardian. Reach the last gate for the fireworks, then let the credits roll.

## Play

Open the downloaded HTML in Chrome or Safari and choose **Play**. All the artwork, effects and music are embedded.

| Action | Mouse | Keyboard |
| --- | --- | --- |
| Walk or stop | Point left or right of Briar. Point at Briar to stop. | Left and right arrows, or A and D |
| Jump | Click once | Space, Up or W |
| Run | Double-click for a running leap. Hold the second click to keep running. | Hold Shift while moving |
| Dive | Drag downward in the air | Down or S |
| Pause | Click the two bars | P |
| Toggle audio | Click the speaker | M |

Try the first jump under the gold box. An ember fires while you move. Wings give you a second jump and let you glide while holding the mouse button or Space. A rose fills your hearts and attracts coins. Starlight protects you for seven seconds. A set of 25 coins adds a heart, or grants temporary protection if all four hearts are full.

Land on soft enemies to bounce. Jump on a skater to leave a shell, then walk into it to send it across the next gap. Avoid spikes and purple thorns. Springs launch you toward higher islands. Keep moving across cracked ground and leave room to stop on ice.

Pink sparkles mark letters above the trail. Each letter holds a different note with the dedication “Christian LOVES Sarah”. You can finish without collecting them. On a locked route, jump through the gold key before you reach the arch. Defeat guardians with jumps or ember shots.

Pass a mailbox to set a checkpoint. Retries are unlimited. **P** shows a four-digit code. Write it down and use **Route Map → Enter Route Code** next time. The code restores access to that level and earlier levels. Scores, collected letters, power-ups and mailbox positions stay in the current session.

## Edit the movie in flashERAS

1. Choose **Examples → Interactive → Petal Post** in the current source build or open the downloaded project with **Open Project** in Mac build 1015.
2. Choose **Test Movie** to play. The authoring Stage shows the title composition before the frame script runs.
3. Open **Actions** on frame 1 for the mouse controls, dedication, camera, music, screens, animated finale and credits. Open **Classes & interfaces → Routes** to change level names, notes and island layouts.
4. In **Library**, open **Courier** or **Princess** to inspect the six poses. **Isles** holds six island widths in five palettes. **Pests** and **Guardians** each have two poses per creature. The movie reuses a pool of these symbols as the camera moves.
5. Save the edited project and choose **Publish → Standalone HTML** to share the game offline.

## Rebuild from source

After [local setup](../../README.md#run-locally), run these commands from the repository root.

```sh
npm run demo:petal-post
npm run test:petal-post
```

The build replaces the repository copies of the editable movie and HTML. Save any changes made in the editor separately before rebuilding.

| File | Responsibility |
| --- | --- |
| [PetalPost.as](PetalPost.as) | Frame 1, display list, input, menus, audio and ending |
| [Routes.as](Routes.as) | Five worlds, 25 paths, letter text and route codes |
| [Garden.as](Garden.as) | Movement, collisions, moving platforms, power-ups, checkpoints and fights at 60 simulation steps per second |
| [Ink.as](Ink.as) | Pixel type, buttons, hearts and particles drawn with AS3 Graphics |
| [build.js](build.js) | Assemble the library and run the same AS3 compiler and HTML publisher as the editor |
| [pixels.js](pixels.js), [garden.js](garden.js), [portraits.js](portraits.js) | Generate the original pixel art and the embedded Glyphs class |
| [score.js](score.js) | Synthesize the six original theme loops and ten cues as PCM audio |

The [browser test](../../tests/browser/petal-post.js) checks the generated project, Test Movie and offline input. Two accelerated runs steer through every level with AS3 events, one by mouse and one by keyboard. Both must find every letter, recover from falls, defeat every guardian and reach the end of the credits. Set `PETAL_OUTPUT` to a directory to capture screenshots or `WEBKIT_BIN` to a Playwright WebKit launcher to run in WebKit.
