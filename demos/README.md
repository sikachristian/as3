# flashERAS demos

## Clockbloom

[Download the playable HTML](Clockbloom.html?raw=1) · [Editable project](../examples/Clockbloom.as3studio) · [Game script](../examples/interactive/Clockbloom.as) · [Gesture recognition](../examples/interactive/StrokeReader.as)

Open the downloaded HTML in a browser. The entire demo works offline. Press **Enter** or choose **Start game**, then draw the mark on an approaching insect. You can also tap the four mark buttons or press **1–4**. Choose an upgrade between waves. Break the Brass Queen's shield by clearing her guards.

![Clockbloom during a Brass Queen shield phase](../docs/images/clockbloom.png)

Watch the frame indicator as the game moves between the six screens. **View AS3** pauses the game to show the running project's source. **Get project** saves an editable copy. Open it in flashERAS and use **Test Movie** to play your changes.

To refresh this demo after editing the project, follow the [local setup](../README.md#run-locally) and run these commands from the repository root.

```sh
npm run proof:clockbloom
cp "build/clockbloom/flashERAS - Clockbloom.html" demos/Clockbloom.html
npm run test:clockbloom
```

## More projects

Try [Orbit Mixer](../examples/Orbit%20Mixer.as3studio), [Pulse Grid](../examples/Pulse%20Grid.as3studio), [Ink](../examples/ink), [Air Time](../examples/Air%20Time.as3studio) and the [interactive studies](../examples/interactive#four-interactive-motion-studies). Open the **Examples** menu in flashERAS for the complete collection.
