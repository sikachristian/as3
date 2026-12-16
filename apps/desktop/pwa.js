// Keep compiled ActionScript inside the same isolated frame used for Test Movie.
export async function pwaFiles(title, player, canvas) {
  const encode = (text) => new TextEncoder().encode(text);
  const files = [];
  const icons = [];
  for (const size of [192, 512]) {
    const tile = document.createElement("canvas");
    tile.width = tile.height = size;
    const ctx = tile.getContext("2d");
    ctx.fillStyle = "#121419";
    ctx.fillRect(0, 0, size, size);
    if (canvas?.width && canvas.height) {
      const scale = size / Math.min(canvas.width, canvas.height);
      const w = canvas.width * scale, h = canvas.height * scale;
      ctx.drawImage(canvas, (size - w) / 2, (size - h) / 2, w, h);
    }
    const src = "icon-" + size + ".png";
    icons.push({ src, sizes: size + "x" + size, type: "image/png" });
    const png = await new Promise((resolve) => tile.toBlob(resolve));
    files.push([src, new Uint8Array(await png.arrayBuffer())]);
  }
  const name = title.trim() || "flashERAS";
  const safe = name.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  files.push(["manifest.webmanifest",encode(JSON.stringify({
    id: "./", name, short_name: Array.from(name).slice(0,12).join(""),
    start_url: "./index.html", scope: "./", display: "standalone",
    background_color: "#121419", theme_color: "#121419", icons
  }, null, 2))]);
  files.push(["player.html",encode(player)]);
  files.push(["index.html",encode(`<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#121419">
<title>${safe}</title>
<link rel="manifest" href="./manifest.webmanifest">
<link rel="icon" href="./icon-192.png">
<link rel="apple-touch-icon" href="./icon-192.png">
<style>body{margin:0;background:#121419}iframe{position:fixed;inset:0;width:100%;height:100%;border:0}</style>
</head><body><iframe title="Interactive project" sandbox="allow-scripts"></iframe>
<script>
fetch("./player.html").then(response => response.text()).then(html => {
  document.querySelector("iframe").srcdoc = html;
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js");</script>
</body></html>`)]);
  const paths = files.map(([file]) => file);
  files.push(["sw.js",encode(`const prefix = "flashERAS:" + self.registration.scope + ":";
const cacheName = prefix + "${crypto.randomUUID()}";
const urls = ${JSON.stringify(paths)}.map(file => new URL(file,self.registration.scope).href);
self.addEventListener("install", event => event.waitUntil(
  caches.open(cacheName).then(cache => cache.addAll(urls)).then(() => self.skipWaiting())
));
self.addEventListener("activate", event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener("fetch", event => {
  if(event.request.method !== "GET") return;
  const url = event.request.url === self.registration.scope ? new URL("index.html",self.registration.scope).href : event.request.url;
  if (urls.includes(url)) event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(url)) || fetch(event.request)));
});`)]);
  files.push(["README.txt",encode("Extract into a dedicated directory on an HTTPS site or localhost. Open index.html online once and use the browser’s Install or Add to Home Screen option. For offline use, keep all files together and wait for the service worker to finish installing. Replace the icons with square PNGs of the same sizes to customize the app.")]);
  return files;
}
