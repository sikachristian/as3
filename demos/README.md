# flashERAS demos

## Petal Post

[Download Petal Post](Petal-Post.html?raw=1) · [Open the editable project](../examples/Petal%20Post.as3studio) · [Game guide and AS3](../examples/petal-post)

Open the HTML offline and choose **Play**. Point to either side of the courier to walk, click to jump and double-click for a running leap. Look for pink sparkles above the main path. Each of the 25 levels has a hidden letter.

![Petal Post title screen](../docs/images/petal-post.png)

Press **P** to pause and note your level code. After reopening the game, choose **Route Map → Enter Route Code**. To rebuild from the repository root, run `npm run demo:petal-post` after setup.

## Cutroom

[Download Cutroom](Cutroom.html?raw=1) · [Watch the narrated build](cutroom/Tutorial.mp4?raw=1) · [Subtitles](cutroom/Tutorial.srt) · [Step-by-step guide](../examples/cutroom/README.md) · [Editable flashERAS project](../examples/Cutroom.as3studio)

Open the HTML offline. Choose **Open / Import** and select [Studio.cutroom](cutroom/Studio.cutroom?raw=1). Press **Space** to play the sample, or import your own video and music into a fresh player.

![The finished eight-second edit with a dissolve and music](../docs/images/cutroom.png)

To follow the tutorial, import [Clockbloom](cutroom/Clockbloom.mp4?raw=1), [Orbit Mixer](cutroom/Orbit.mp4?raw=1) and [Springs](cutroom/Springs.wav?raw=1). Assemble the videos on V1, lay music on A1 and place a marker at four seconds. Set a twelve-frame dissolve on the second shot. Save your project before exporting MP4 and WebM. Run `npm run demo:cutroom` from the repository root to regenerate the standalone player.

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
