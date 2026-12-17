# Four interactive motion studies

In **Examples**, change **Studio** to **Interactive**. Choose a card and press **Test Movie**. To edit a behavior, open **Actions** on frame 1 of the root timeline. Double-click a symbol to change its artwork. Publish to HTML for a standalone player.

These projects explore interactions from the Rive community with new vector artwork, original sound design and ActionScript 3. Each project contains its own frame script. The adjacent `.as` files are readable copies for review. They depend on the named instances in the project.

| Project and frame script | Try this | Rive reference |
| --- | --- | --- |
| [Pip](../Pip.as3studio) · [AS3](Pip.as) | Move the pointer or drag Head and Eyes in opposite directions. Gaze closes 25% of the distance to its target per frame, the head 14%. The leaves settle at three different rates. | [Interactive Character Rig by aln.omrv](https://rive.app/marketplace/28370-53642-interactive-character-rig-bones-joysticks-and-data-binding/) |
| [Peek](../Peek.as3studio) · [AS3](Peek.as) | Type a fictional address. Tap the mock password to cover the eyes, then choose Show. Sign in and reset. The demo runs locally. There is no account, password input or authentication. | [Animated Login Character by animatedom](https://rive.app/community/files/8696-16648-animated-login-character/) |
| [Relay](../Relay.as3studio) · [AS3](Relay.as) | Play, scrub, pause and change tracks. Drag the knob vertically to adjust volume. Three eight-second mono synth studies use sample-derived waveforms and an audio-clock playhead. The bars illustrate the rhythmic envelopes. | [Audio Player by RiottersDesign](https://rive.app/community/files/28160-53178-audio-player/) |
| [Switchboard](../Switchboard.as3studio) · [AS3](Switchboard.as) | Toggle focus, slide left for a simulated payment, play music, increase the daily target, expand the stack and scrub the wheel. The controls hold their own state. No funds or files move. | [Interactive UI Motion Showcase by robin-islam](https://www.rive.app/marketplace/28467-53824-interactive-ui-motion-showcase-rive-components-collection/) |

Reference layouts and concepts are credited under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The characters, compositions, controls and implementation were adapted for flashERAS. No Rive runtime or .riv import is required. Peek includes a synthesized British English greeting made with Kokoro (bm_george).

Run `node tests/browser/interactive.js` from the repository root to check the frame scripts, exports and playback.
