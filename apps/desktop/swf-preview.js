// Source is never interpolated into the frame. Transfer the selected bytes
// only after the isolated player is ready. The frame gets no Studio token.
const $ = (id) => document.getElementById(id);
const dialog = $("swfPreview");
const screen = $("swfScreen");
const status = $("swfInfo");
const toggle = $("pauseSwf");
const restart = $("restartSwf");
const runtime = location.origin + "/ruffle/";
const shell = `<!doctype html>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' ${runtime}; connect-src ${runtime}; img-src data: blob:; media-src blob:; style-src 'unsafe-inline'; worker-src blob:; base-uri 'none'">
<style>html,body,ruffle-player { display:block; width:100%; height:100%; margin:0; background:black }</style>
<body>
<script>window.RufflePlayer={config:{polyfills:false,publicPath:"${runtime}"}}</script>
<script src="${runtime}ruffle.js" crossorigin="anonymous"></script>
<script>
  const report = (state, text) => parent.postMessage({state, text}, "*");
  let player;
  onmessage = async event => {
    if (event.source !== parent) return;
    try {
      if (event.data instanceof ArrayBuffer) {
        const movie = RufflePlayer.newest().createPlayer();
        document.body.append(movie);
        player = movie.ruffle();
        await player.load({
          data: new Uint8Array(event.data), autoplay: "off", allowScriptAccess: false,
          openUrlMode: "deny", allowNetworking: "none", contextMenu: "off",
          maxExecutionDuration: 5, logLevel: "error"
        });
      } else if (event.data === "pause") {
        player.suspend();
        report("paused", "Paused");
        return;
      }
      let scheduled = false, last;
      player.traceObserver = value => {
        last = String(value).slice(0, 512);
        if (!scheduled) requestAnimationFrame(() => {
          scheduled = false;
          report("trace", last);
        });
        scheduled = true;
      };
      player.resume();
      report("playing", "Playing locally with Ruffle · Network access disabled");
    } catch (error) {
      report("error", "Cannot play this SWF. " + error.message);
    }
  };
</script>`;

// Check the actual decompressed byte count before handing a movie to WASM.
// The FWS conversion also prevents a second decompression in the player.
async function readMovie(file) {
  const limit = 64 * 1024 * 1024;
  const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  function check(ok) {
    if (!ok) throw Error("Choose a valid FWS or CWS movie up to 64 MiB.");
  }
  check(
    file.size <= limit &&
      [67, 70].includes(header[0]) &&
      header[1] === 87 &&
      header[2] === 83 &&
      header.length === 8,
  );
  const size = new DataView(header.buffer).getUint32(4, true);
  check(size >= 16 && size <= limit);
  const bytes = new Uint8Array(size);
  bytes.set(header);
  bytes[0] = 70;
  let input = file.slice(8).stream();
  if (header[0] === 67)
    input = input.pipeThrough(new DecompressionStream("deflate"));
  let offset = 8;
  for await (const chunk of input) {
    check(offset + chunk.length <= size);
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  check(offset === size);
  return bytes.buffer;
}

$("closeSwf").onclick = () => dialog.close();
dialog.onclose = () => {
  restart.onclick = null;
  screen.replaceChildren();
};
window.addEventListener("message", (event) => {
  const frame = screen.firstChild;
  if (!frame || event.source !== frame.contentWindow) return;
  const { state, text } = event.data;
  status.textContent = text;
  if (state === "trace") return;
  toggle.textContent = state === "paused" ? "Resume" : "Pause";
  toggle.disabled = restart.disabled = state === "error";
});
function send(command) {
  toggle.disabled = restart.disabled = true;
  const frame = screen.firstChild;
  frame.contentWindow.postMessage(command, "*");
  frame.focus();
}
toggle.onclick = () =>
  send(toggle.textContent === "Pause" ? "pause" : "resume");
export function preview(file) {
  dialog.showModal();
  restart.onclick = () => load(file);
  return load(file);
}

async function load(file) {
  $("swfTitle").textContent = file.name;
  status.textContent = "Opening local movie…";
  toggle.disabled = restart.disabled = true;
  const frame = document.createElement("iframe");
  frame.title = "SWF player";
  frame.sandbox = "allow-scripts";
  frame.referrerPolicy = "no-referrer";
  screen.replaceChildren(frame);
  try {
    const data = await readMovie(file);
    frame.onload = () => {
      frame.contentWindow.postMessage(data, "*", [data]);
      frame.focus();
    };
    frame.srcdoc = shell;
  } catch (error) {
    status.textContent = error.message;
    frame.remove();
  }
}
