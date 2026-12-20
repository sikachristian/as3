import { createServer } from "node:http";
import { readFileSync } from "node:fs";

export function serve() {
  return createServer((req, res) => {
    const name = req.url.split("/").pop() || "index.html";
    if (
      ![
        "index.html",
        "bundled.html",
        "app.js",
        "project.js",
        "player.js",
        "bytes.js",
        "keyframes.js",
        "tween-guides.js",
        "shape-tween.js",
        "skin-mesh.js",
        "motion.js",
        "audio-cues.js",
        "graphics.js",
        "canvas-filters.js",
        "native-controls.js",
        "media-deck.js",
        "clip-timeline.js",
        "list-controls.js",
        "rectangle.js",
        "player-audio.js",
        "player-clock.js",
        "player-images.js",
        "player-input.js",
        "renderer.js",
        "display-list.js",
        "bindings.js",
        "text.js",
        "artwork.js",
        "devices.js",
        "sound.js",
        "errors.js",
        "network.js",
        "events.js",
        "bundle.js",
      ].includes(name)
    ) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      "Content-Type": name.endsWith(".js") ? "text/javascript" : "text/html",
      "Content-Security-Policy":
        "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self'; media-src blob:",
    });
    res.end(readFileSync("dist/" + name));
  });
}
