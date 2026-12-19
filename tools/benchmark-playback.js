import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const allFrames = process.argv.includes("--all-frames");
const direct = process.argv.includes("--direct-readback");
const fullLoops = process.argv.includes("--full-loops");
const fullAirTime = process.argv.includes("--full-airtime");
const port = Number(
  process.argv.slice(2).find((arg) => !arg.startsWith("--")) ?? 4174,
);
const browser = await chromium.launch(
  process.env.CHROME_BIN
    ? { executablePath: process.env.CHROME_BIN }
    : { channel: "chrome" },
);
try {
  const page = await browser.newPage({
    viewport: { width: 1366, height: 860 },
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("http://127.0.0.1:" + port, { waitUntil: "networkidle" });
  const projects = ["station", "posing", "airtime", "crowd", "exposures"];
  if (process.argv.includes("--paint")) projects.push("paint");
  if (process.argv.includes("--motion")) projects.push("motion");
  for (const name of projects) {
    const project = await page.evaluate(async (name) => {
      if (name === "airtime" || name === "posing")
        return (await fetch("/" + name)).json();
      const [doc] = await (await fetch("/examples")).json();
      if (name === "exposures") {
        const root = doc.scene.symbols[doc.scene.root];
        root.frames = 48;
        root.children = Array.from({ length: 1200 }, (_, i) => ({
          name: "signal" + i,
          symbol: "light",
          x: 10 + (i % 60) * 13,
          y: 10 + Math.floor(i / 60) * 17,
          show: [(i % 12) + 1, 36 + (i % 12)],
        }));
      }
      if (name === "motion") {
        const root = doc.scene.symbols[doc.scene.root];
        root.frames = 49;
        root.children = Array.from({ length: 240 }, (_, i) => {
          const x = 14 + (i % 20) * 38;
          const y = 14 + Math.floor(i / 20) * 28;
          const keys = {};
          for (const frame of [1, 17, 33, 49]) {
            const offset = frame === 17 ? 10 : frame === 33 ? -8 : 0;
            keys[frame] = {
              x: x + offset,
              y: y - offset,
              scaleX: 1 + offset / 30,
              scaleY: 1 - offset / 30,
              visible: true,
              tween: frame !== 49,
              ease: [0.22, 0.1, 0.35, 1],
            };
          }
          return { name: "spark" + i, symbol: "light", keys };
        });
      }
      if (name === "paint") {
        // A single editable brush stroke repeated across moving instances.
        const root = doc.scene.symbols[doc.scene.root];
        const polys = Array.from({ length: 100 }, (_, i) =>
          Array.from({ length: 24 }, (_, j) => {
            const angle = (Math.PI * j) / 12;
            return [
              5 + i * 0.7 + 4 * Math.cos(angle),
              16 + 10 * Math.sin(i / 12) + 4 * Math.sin(angle),
            ];
          }),
        );
        doc.scene.symbols.ribbon = {
          frames: 1,
          w: 80,
          h: 32,
          art: [["paint", 0, 0, polys, 0, "#ffb947"]],
        };
        root.frames = 48;
        root.children = Array.from({ length: 32 }, (_, i) => ({
          name: "stroke" + i,
          symbol: "ribbon",
          x: 10 + (i % 8) * 94,
          track: [
            "y",
            1,
            48,
            20 + Math.floor(i / 8) * 80,
            60 + Math.floor(i / 8) * 80,
            "linear",
          ],
        }));
      }
      if (name === "crowd") {
        const root = doc.scene.symbols[doc.scene.root];
        root.children = Array.from({ length: 120 }, (_, i) => ({
          name: "clock" + i,
          symbol: "clock",
          x: 30 + 65 * (i % 12),
          y: 18 + 36 * Math.floor(i / 12),
          start: (i % 24) + 1,
          scaleX: 0.35,
          scaleY: 0.35,
        }));
      }
      return doc;
    }, name);
    await page.setInputFiles("#file", {
      name: name + ".as3studio",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(project)),
    });
    await page.waitForFunction(
      () =>
        !document.getElementById("file").disabled &&
        document.querySelector("#art canvas"),
    );
    const result = await page.evaluate(
      async ({ scene, allFrames, frameCount, direct }) => {
        await document.fonts.ready;
        const { createPlayer } = await import("/player.js");
        for (const def of Object.values(scene.symbols)) delete def.scripts;
        const measure = async (advance, container) => {
          let previous,
            changes = 0;
          const times = [],
            frames = [],
            submit = [],
            copies = [],
            reads = [];
          const source = container.querySelector("canvas");
          // Preserve the historical staging path for cross-version comparisons.
          // Native-size sprite export can read the player canvas directly.
          let staging;
          if (!direct) {
            staging = new OffscreenCanvas(source.width, source.height)
              .getContext("2d", { willReadFrequently: true });
            staging.globalCompositeOperation = "copy";
          }
          for (let i = 0; i < frameCount; i++) {
            const start = performance.now();
            advance();
            await Promise.resolve();
            const canvas = container.querySelector("canvas");
            const submitted = performance.now();
            const read = staging ?? canvas.getContext("2d");
            if (staging) staging.drawImage(canvas, 0, 0);
            const copied = performance.now();
            const pixels = read.getImageData(0, 0, canvas.width, canvas.height);
            const finished = performance.now();
            if (i >= 4) {
              submit.push(submitted - start);
              copies.push(staging ? copied - submitted : 0);
              reads.push(finished - copied);
              times.push(finished - start);
            }
            if (previous && previous !== canvas) changes++;
            previous = canvas;
            if (allFrames || [0, 5, 15, 23, 35].includes(i)) {
              const digest = await crypto.subtle.digest("SHA-256", pixels.data);
              frames.push(
                Array.from(new Uint8Array(digest), (x) =>
                  x.toString(16).padStart(2, "0"),
                ).join(""),
              );
            }
          }
          times.sort((a, b) => a - b);
          submit.sort((a, b) => a - b);
          const middle = Math.floor(times.length / 2);
          const tail = Math.ceil(times.length * 0.95) - 1;
          return {
            submit: submit[middle],
            submitP95: submit[tail],
            readback: direct ? "direct" : "staged",
            copyP95: copies.sort((a, b) => a - b)[tail],
            readP95: reads.sort((a, b) => a - b)[tail],
            median: times[middle],
            p95: times[tail],
            changes,
            frames,
          };
        };
        const play = document.getElementById("play"),
          original = window.setInterval;
        let pulse, editor;
        window.setInterval = (fn) => {
          pulse = fn;
          return -1;
        };
        try {
          play.click();
          editor = await measure(() => pulse(), document.getElementById("art"));
        } finally {
          window.setInterval = original;
          play.click();
        }
        const container = document.createElement("div");
        const player = await createPlayer({
          container,
          project: { scene, link: ({ flash }) => flash.display.MovieClip },
        });
        const runtime = await measure(() => player.step(), container);
        player.destroy();
        return { editor, runtime };
      },
      {
        scene: project.scene,
        direct,
        allFrames,
        frameCount: fullLoops || (fullAirTime && name === "airtime")
          ? project.scene.symbols[project.scene.root].frames
          : 36,
      },
    );
    for (const mode of ["editor", "runtime"])
      assert.ok(
        new Set(result[mode].frames).size > 1,
        name + " " + mode + " did not animate",
      );
    console.log(JSON.stringify({ name, ...result }));
    await page.click("#projects");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
