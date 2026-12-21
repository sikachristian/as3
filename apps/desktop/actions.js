import { addMessage } from "./workspace.js";
import { bundle } from "./zip.js";

export function setupActions(session, {
  $, note, current, checkpoint, missingVideo, download, refresh, stop, undoDraft, keepNote,
}) {
  const assistant = $("assistant");
  let draft;
  function clearDraft() {
    if (draft && assistant.open) addMessage($("aiStatus").textContent, "reply");
    draft = null;
    $("review").hidden = true;
    $("aiApply").disabled = true;
    $("aiCode").value = "";
    $("aiStatus").textContent = "";
    $("aiApply").textContent = "Apply to frame";
    $("editDraft").hidden = false;
    $("undoDraft").hidden = true;
    $("reviewHint").textContent = "Review the script before running it.";
  }
  $("ask").onclick = () => {
    stop();
    clearDraft();
    $("frameChip").textContent = "Frame " + String(session.frame).padStart(2, "0");
    $("aiContext").textContent =
      session.doc.name +
      "　 /　 " +
      $("crumbs").lastElementChild.textContent +
      "　 /　 " +
      $("frameChip").textContent;
    $("departExample").hidden = !session.items.some((x) => x.name === "departButton");
    $("provider").value = "openai";
    $("provider").onchange();
    $("chatHistory").replaceChildren();
    $("aiWelcome").hidden = false;
    assistant.showModal();
    $("aiPrompt").focus();
  };
  $("newChat").onclick = () => {
    clearDraft();
    $("aiPrompt").value = "";
    $("chatHistory").replaceChildren();
    $("aiWelcome").hidden = false;
    $("aiPrompt").focus();
  };
  $("aiPrompt").oninput = clearDraft;
  $("departExample").onclick = () => {
    clearDraft();
    $("provider").value = "openai";
    $("provider").onchange();
    $("aiPrompt").value =
      'Make departButton jump to the "departure" label when clicked.';
  };
  $("provider").onchange = () => {
    const label =
      $("provider").value == "local" ? "Run local recipe" : "Send to OpenAI";
    $("aiGenerate").title = label;
    $("aiGenerate").setAttribute("aria-label", label);
  };
  $("rigExample").onclick = () => {
    clearDraft();
    $("aiPrompt").value =
      "Build a skeleton for the character with draggable hands and feet.";
  };
  $("orbExample").onclick = () => {
    clearDraft();
    $("aiPrompt").value =
      'Make a globular button that lights up on mouseover. When clicked, play "fun movie clip".';
  };
  async function ask(local) {
    clearDraft();
    const prompt = $("aiPrompt").value.trim();
    if (!prompt) {
      $("aiPrompt").focus();
      return;
    }
    addMessage(prompt, "user");
    assistant.setAttribute("aria-busy", "true");
    const busy = [
      $("aiGenerate"),
      $("provider"),
      $("newChat"),
      $("aiPrompt"),
      $("orbExample"),
      $("rigExample"),
      $("aiCancel"),
    ];
    for (const control of busy) control.disabled = true;
    const controller = new AbortController();
    $("stopGeneration").hidden = false;
    $("stopGeneration").onclick = () => controller.abort();
    assistant.oncancel = (e) => e.preventDefault();
    $("aiStatus").textContent = local
      ? "Compiling local recipe…"
      : "Requesting AS3 from OpenAI and checking it with the compiler…";
    try {
      const response = await fetch("/assistant", {
        signal: controller.signal,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project: session.doc,
          id: session.path.at(-1),
          frame: session.frame,
          prompt,
          selection: current()?.name,
          local,
        }),
      });
      if (!response.ok) throw Error(await response.text());
      draft = await response.json();
      $("aiCode").value = draft.code;
      $("aiStatus").textContent = "Compiled · " + draft.summary;
      $("aiApply").disabled = false;
      $("review").hidden = false;
      $("aiPrompt").value = "";
      $("aiStatus").scrollIntoView({ block: "start" });
    } catch (err) {
      $("aiStatus").textContent = controller.signal.aborted
        ? "Generation stopped."
        : err.message;
    } finally {
      for (const control of busy) control.disabled = false;
      $("stopGeneration").hidden = true;
      assistant.removeAttribute("aria-busy");
      assistant.oncancel = null;
    }
  }
  $("aiGenerate").onclick = () => ask($("provider").value === "local");
  $("editDraft").onclick = () => {
    assistant.close();
    openActions(false, true);
    $("script").value = draft.code;
    numberLines();
  };
  $("undoDraft").onclick = () => {
    undoDraft();
    $("aiApply").textContent = "Apply to frame";
    $("aiApply").disabled = false;
    $("editDraft").hidden = false;
    $("undoDraft").hidden = true;
    $("reviewHint").textContent = "Changes undone.";
  };
  function insertDraftItems() {
    for (const binding of draft.bindings ?? [])
      session.items.find((c) => c.name === binding.name).ik = binding.ik;
    Object.assign(session.scene.symbols, draft.defs);
    session.items.push(...draft.additions);
  }
  $("aiApply").onclick = () => {
    checkpoint("Apply assistant changes");
    insertDraftItems();
    session.actions[session.frame] = draft.code;
    $("aiApply").disabled = true;
    $("aiApply").textContent =
      "Applied to frame " + String(session.frame).padStart(2, "0");
    $("editDraft").hidden = true;
    $("undoDraft").hidden = false;
    $("reviewHint").textContent = "Test Movie to try the interaction.";
    refresh();
    note(
      "Applied AS3. Review in Actions or run Test Movie. Undo restores the previous version.",
    );
  };
  // Edit project-local definitions separately so pending frame edits survive
  // file changes. Apply the entire draft as one undoable document operation.
  let sourceDraft;
  const classKey = () => language.value === "2" ? "classicSources" : "sources";
  function selectSource() {
    const name = $("sourcePicker").value;
    $("formatSource").disabled = !name;
    $("sourceBody").disabled = $("removeSource").disabled = !name;
    $("sourceBody").value = sourceDraft.get(name) ?? "";
    $("sourceHelp").textContent =
      language.value === "2" ? "One AS2 class or interface per file. Match the type name to the file."
        : "One public type per file in the default package.";
  }
  function listSources(name) {
    const picker = $("sourcePicker");
    picker.replaceChildren();
    for (const key of sourceDraft.keys())
      picker.add(new Option(key + ".as", key));
    if (name) picker.value = name;
    selectSource();
  }
  $("manageSources").onclick = () => {
    $("formatSource").hidden = language.value === "2";
    sourceDraft = new Map(Object.entries(session.doc[classKey()] ?? {}));
    $("sourceName").value = "";
    listSources();
    $("sourceFiles").showModal();
  };
  $("sourcePicker").onchange = selectSource;
  $("sourceBody").oninput = () =>
    sourceDraft.set($("sourcePicker").value, $("sourceBody").value);
  $("removeSource").onclick = () => {
    sourceDraft.delete($("sourcePicker").value);
    listSources();
  };
  for (const type of ["Class", "Interface"])
    $("add" + type).onclick = () => {
      const name = $("sourceName").value.trim().replace(/\.as$/, "");
      if (
        !/^[A-Z]\w*$/.test(name) ||
        /^(Main|Object|String|Number|Boolean|Function|Array|Class|Map|Language|Error|ArgumentError|TypeError|RangeError)$/.test(
          name,
        ) ||
        sourceDraft.has(name) ||
        (language.value === "3" && Object.values(session.scene.symbols).some((d) => d.linkage === name))
      ) {
        $("sourceHelp").textContent =
          "Use a unique, non-reserved type starting with a capital letter.";
        return;
      }
      sourceDraft.set(
        name,
        language.value === "2" ? type.toLowerCase() + " " + name + " {\n    \n}\n" :
        "package {\n    public " +
          type.toLowerCase() +
          " " +
          name +
          " {\n        \n    }\n}\n",
      );
      $("sourceName").value = "";
      listSources(name);
      $("sourceBody").focus();
    };
  $("saveSources").onclick = () => {
    checkpoint("Edit project sources");
    session.doc[classKey()] = Object.fromEntries(sourceDraft);
    $("sourceFiles").close();
    refresh();
  };

  $("manageLocal").onclick = async () => {
    const { editFiles } = await import("./project-files.js");
    editFiles(session.doc, files => {
      checkpoint("Edit local files");
      session.doc.classicFiles = files;
      refresh();
    });
  };
  let mainSource = false;
  let instanceSource = false;
  const language = $("actionVersion");
  function updateLanguage() {
    const classic = language.value !== "3";
    $("actionsTitle").textContent = "Actions · AS" + language.value;
    $("mainSource").hidden = $("formatScript").hidden = $("debugMovie").hidden = classic;
    $("manageSources").hidden = language.value === "1";
    $("manageLocal").hidden = !classic;
    $("manageSources").textContent = classic ? "AS2 classes" : "Classes & interfaces";
    $("instanceSource").hidden = !classic || !current();
    language.disabled = mainSource || instanceSource || $("frameSource").disabled;
    const changing = +language.value !== (session.doc.actionScriptVersion ?? 3);
    $("classicHint").hidden = !classic && !changing;
    $("classicHint").textContent = changing
      ? "Apply changes the language for the whole project. Existing code is kept without translation."
      : instanceSource
        ? "Use on (release) { play(); } for buttons or onClipEvent (enterFrame) { _x++; } for clips."
        : "Frame actions run in Test Movie and published HTML. Review imported code before running it.";
    const archive = session.doc.legacy;
    const linked = archive?.importReport?.boundActions;
    if (classic && linked !== undefined)
      $("classicHint").prepend("Imported " + linked + " of " + archive.scripts.length + " actions. ");
  }
  language.onchange = updateLanguage;
  const breakpoints = new Set();
  $("lineNumbers").onclick = (event) => {
    const n = Number(event.target.dataset.line);
    if (!n) return;
    if (!breakpoints.delete(n)) breakpoints.add(n);
    numberLines();
  };
  function numberLines() {
    const count = $("script").value.split("\n").length;
    $("lineNumbers").replaceChildren(
      ...Array.from({ length: count }, (_, i) => {
        const n = i + 1,
          mark = document.createElement("span");
        mark.dataset.line = n;
        mark.textContent = n;
        mark.title = "Toggle breakpoint on line " + n;
        mark.classList.toggle("breakpoint", breakpoints.has(n));
        return mark;
      }),
    );
    $("lineNumbers").scrollTop = $("script").scrollTop;
  }
  // Match positions by non-whitespace characters so indentation and line
  // breaks can change without moving the caret or breakpoints off their tokens.
  function formatPositions(before, after, offsets) {
    let i = 0,
      j = 0;
    const mapped = new Map();
    for (const offset of [...offsets].sort((a, b) => a - b)) {
      while (i < offset) {
        if (!/\s/.test(before[i])) {
          while (j < after.length && /\s/.test(after[j])) j++;
          j++;
        }
        i++;
      }
      while (j < after.length && /\s/.test(after[j])) j++;
      mapped.set(offset, Math.min(j, after.length));
    }
    return mapped;
  }
  function bindFormat(button, field, isScript) {
    const active = () => (isScript ? mainSource : $("sourcePicker").value);
    button.onclick = async () => {
      const before = field.value,
        target = active(),
        dialog = field.closest("dialog");
      if (!before.trim()) return field.focus();
      const controller = new AbortController();
      const cancel = () => controller.abort();
      dialog.addEventListener("close", cancel, { once: true });
      button.disabled = true;
      button.textContent = "Formatting…";
      try {
        const response = await fetch("/format", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ source: before }),
          signal: controller.signal,
        });
        const after = (await response.text()).replaceAll("\r\n", "\n");
        if (!dialog.open || active() !== target || field.value !== before) return;
        if (!response.ok) throw Error(after);
        field.focus();
        if (after === before) return;
        const start = field.selectionStart,
          end = field.selectionEnd;
        const lines = isScript ? [...breakpoints] : [];
        const starts = [0];
        for (const match of before.matchAll(/\n/g)) starts.push(match.index + 1);
        const offsets = lines
          .map((n) => starts[n - 1])
          .filter((n) => n !== undefined);
        const map = formatPositions(before, after, [start, end, ...offsets]);
        // Use Chrome's native editing transaction for Cmd/Ctrl+Z.
        field.select();
        if (!document.execCommand("insertText", false, after)) {
          field.value = after;
          field.dispatchEvent(new Event("input", { bubbles: true }));
        }
        field.setSelectionRange(map.get(start), map.get(end));
        if (isScript) {
          breakpoints.clear();
          for (const offset of offsets)
            breakpoints.add(after.slice(0, map.get(offset)).split("\n").length);
          numberLines();
        }
      } catch (error) {
        if (!controller.signal.aborted)
          alert("Unable to format ActionScript.\n" + error.message);
      } finally {
        dialog.removeEventListener("close", cancel);
        button.disabled = field.disabled;
        button.textContent = "Format";
      }
    };
  }
  bindFormat($("formatScript"), $("script"), true);
  bindFormat($("formatSource"), $("sourceBody"), false);
  let previousLines;
  $("script").oninput = () => {
    const lines = $("script").value.split("\n");
    let start = 0,
      tail = 0;
    while (start < lines.length && lines[start] === previousLines[start]) start++;
    while (
      tail < Math.min(previousLines.length, lines.length) - start &&
      lines.at(-1 - tail) === previousLines.at(-1 - tail)
    )
      tail++;
    const old = [...breakpoints];
    breakpoints.clear();
    for (const n of old) {
      if (n > previousLines.length - tail)
        breakpoints.add(n + lines.length - previousLines.length);
      else if (n <= lines.length - tail) breakpoints.add(n);
    }
    previousLines = lines;
    numberLines();
  };
  $("script").onscroll = numberLines;
  function savedFrame() {
    const archive = session.doc.legacy;
    if (!archive?.frameOwners) return "";
    if (instanceSource) return archive.instanceSources?.[current().archivedAction];
    return archive.scripts
      .filter((s, i) => archive.frameOwners[i] === session.path.at(-1) &&
        s.frame === session.frame && s.kind !== "instance")
      .map(s => s.source).join("\n");
  }
  $("restoreFrame").onclick = () => {
    $("script").value = savedFrame();
    $("script").dispatchEvent(new Event("input"));
    $("script").focus();
  };
  // Keep independent buffers until Apply commits this dialog as one edit.
  const edits = new Map();
  const sourceKey = () => instanceSource ? "instance" : mainSource ? "main" : "frame";
  function rememberSource() {
    edits.set(sourceKey(), $("script").value);
  }
  function loadSource(main, instance = false) {
    if ($("code").open) rememberSource();
    breakpoints.clear();
    mainSource = main;
    instanceSource = instance;
    updateLanguage();
    $("restoreFrame").hidden = main || !savedFrame();
    $("restoreFrame").textContent = instance ? "Recovered instance" : "Recovered frame";
    $("restoreFrame").title = "Review the original FLA " + (instance ? "handler" : "frame action");
    $("instanceSource").setAttribute("aria-pressed", String(instance));
    $("frameSource").setAttribute("aria-pressed", String(!main && !instance));
    $("mainSource").setAttribute("aria-pressed", String(main));
    $("codeContext").textContent = instance ? current().name : main
      ? "Main.as"
      : $("crumbs").lastElementChild.textContent +
        "　/　Frame " +
        String(session.frame).padStart(2, "0");
    $("script").value = edits.get(sourceKey()) ?? (instance
      ? (current().instanceActions ?? "")
      : main ? session.doc.main : (session.actions[session.frame] ?? ""));
    previousLines = $("script").value.split("\n");
    numberLines();
  }
  function openActions(main, editing = false) {
    edits.clear();
    $("manageSources").disabled = editing;
    $("mainSource").disabled = $("frameSource").disabled = editing;
    stop();
    language.value = String(session.doc.actionScriptVersion ?? 3);
    loadSource(main && language.value === "3");
    $("code").showModal();
  }
  $("actions").onclick = () => openActions(mainSource);
  $("mainSource").onclick = () => loadSource(true);
  $("frameSource").onclick = () => loadSource(false);
  $("instanceSource").onclick = () => loadSource(false, true);
  $("debugMovie").onclick = () => {
    const file = mainSource
      ? "Main.as"
      : (session.path.length > 1 ? session.path.at(-1) + "/" : "") + "frame" + session.frame + ".as";
    $("apply").click();
    compile(false, { file, lines: [...breakpoints] });
  };
  $("apply").onclick = () => {
    checkpoint("Apply ActionScript");
    if ($("mainSource").disabled) insertDraftItems();
    session.doc.actionScriptVersion = Number(language.value);
    rememberSource();
    for (const [key, text] of edits) {
      if (key === "instance") current().instanceActions = text;
      else if (key === "main") session.doc.main = text;
      else if (text.trim()) session.actions[session.frame] = text;
      else delete session.actions[session.frame];
    }
    $("code").close();
    refresh();
  };
  document
    .querySelectorAll("[data-close]")
    .forEach((b) => (b.onclick = () => b.closest("dialog").close()));
  const iframe = document.querySelector("iframe");
  $("deviceKind").onchange = () => {
    const fields = {
      key: [["Key code", 16777238, 0, 4294967295]],
      motion: [
        ["X (g)", 0],
        ["Y (g)", 0],
        ["Z (g)", 1],
      ],
      location: [
        ["Latitude", 0, -90, 90],
        ["Longitude", 0, -180, 180],
      ],
      touch: [
        ["Center X", session.scene.width / 2],
        ["Center Y", session.scene.height / 2],
      ],
    };
    $("deviceFields").replaceChildren(
      ...fields[$("deviceKind").value].map(([name, value, min, max]) => {
        const label = document.createElement("label"),
          input = document.createElement("input");
        input.type = "number";
        input.required = true;
        input.step = $("deviceKind").value === "key" ? "1" : "any";
        input.value = value;
        if (min !== undefined) {
          input.min = min;
          input.max = max;
        }
        label.append(name, input);
        return label;
      }),
    );
  };
  $("deviceInput").onsubmit = (e) => {
    e.preventDefault();
    const values = Array.from(
      $("deviceFields").querySelectorAll("input"),
      (input) => input.valueAsNumber,
    );
    iframe.contentWindow.postMessage(
      { as3Simulation: { kind: $("deviceKind").value, values } },
      "*",
    );
  };
  // Keep Test Movie sandboxed. Only an explicit click in the editor can
  // save a local render. Neither a path nor a URL is accepted from the movie.
  const resultFile = $("saveResult");
  const sample = $("openSample");
  let sampleRequest;
  sample.onclick = async () => {
    sample.disabled = true;
    $("error").textContent = "";
    sampleRequest = new AbortController();
    try {
      const response = await fetch("/cutroom-sample", { signal: sampleRequest.signal });
      if (!response.ok) throw Error("Could not load Studio.cutroom. Try again or use Open / Import.");
      const file = new File([await response.blob()], "Studio.cutroom");
      iframe.contentWindow.postMessage({ as3Sample: file }, "*");
    } catch (error) {
      $("error").textContent = error.message;
    } finally {
      sample.disabled = false;
      sampleRequest = null;
    }
  };
  function clearResult() {
    resultFile.hidden = true;
    resultFile.onclick = null;
  }
  window.addEventListener("message", (event) => {
    if (event.source === iframe.contentWindow && typeof event.data?.as3SampleReady === "boolean") {
      sample.hidden = !event.data.as3SampleReady;
      return;
    }
    if (event.source === iframe.contentWindow && event.data?.as3Export instanceof Blob &&
        /^Sequence[.](mp4|webm|cutroom)$/.test(event.data.name)) {
      const { name, as3Export } = event.data;
      resultFile.hidden = false;
      resultFile.textContent = "Save " + name;
      resultFile.onclick = () => {
        download(as3Export, name.slice(8), "Sequence");
        clearResult();
      };
      return;
    }
    if (
      event.source !== iframe.contentWindow ||
      typeof event.data?.as3Trace !== "string"
    )
      return;
    const output = $("outputLog");
    output.textContent = (output.textContent + event.data.as3Trace + "\n").slice(
      -32000,
    );
    output.scrollTop = output.scrollHeight;
  });
  $("movie").onclose = () => {
    clearResult();
    sample.hidden = true;
    sampleRequest?.abort();
    iframe.removeAttribute("srcdoc");
  };
  $("webTarget").onchange = () => { $("pwaHelp").hidden = $("webTarget").value !== "pwa"; };
  async function compile(publish, debug) {
    const pwa = publish && $("webTarget").value === "pwa";
    const projectName = session.doc.name;
    const icon = $("art").querySelector("canvas");
    if (missingVideo()) return;
    stop();
    $("outputLog").textContent = "";
    $("error").textContent = "";
    $("simulator").hidden = true;
    iframe.hidden = true;
    $("result").textContent = "Compiling ActionScript…";
    $("movie").classList.toggle("mediaWorkspace", !!session.scene.mediaWorkspace);
    $("movie").showModal();
    const response = await fetch("/compile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...session.doc, legacy: undefined, debug,
        classicFiles: session.doc.actionScriptVersion < 3 ? session.doc.classicFiles : undefined,
        classicSources: session.doc.actionScriptVersion === 2 ? session.doc.classicSources : undefined,
        audioProfiles: publish ? session.doc.audioProfiles : undefined }),
    });
    const body = await response.text();
    if (!response.ok) {
      $("result").textContent = "Build failed";
      $("error").textContent = body;
      return;
    }
    if (publish) {
      if (pwa) {
        $("movie").close();
        try {
          const { pwaFiles } = await import("./pwa.js");
          download(bundle(await pwaFiles(projectName, body, icon)), "-pwa.zip", projectName);
          note("PWA exported. Serve the extracted files over HTTPS or localhost.");
        } catch (error) { note("PWA export failed. " + error.message); }
        return;
      }
      download(body, ".html");
      $("movie").close();
      note("Standalone HTML exported.");
      // Keep compiled user code in the same isolated frame as Test Movie.
      const open = document.createElement("a");
      open.textContent = "Open in browser";
      open.target = "_blank";
      open.rel = "noopener";
      const page = document.implementation.createHTMLDocument(session.doc.name);
      const stage = page.createElement("iframe");
      stage.setAttribute("sandbox", "allow-scripts");
      stage.title = session.doc.name;
      stage.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0";
      stage.srcdoc = body;
      page.body.append(stage);
      const url = URL.createObjectURL(new Blob(["<!doctype html>", page.documentElement.outerHTML], {type:"text/html;charset=utf-8"}));
      open.href = url;
      open.style.color = "inherit";
      $("note").append(" ", open);
      keepNote();
      $("note").classList.remove("toast");
      setTimeout(() => { URL.revokeObjectURL(url); open.remove(); }, 300000);
      return;
    }
    $("result").textContent = debug
      ? "Debug Movie · Chrome DevTools"
      : "Test Movie";
    iframe.style.setProperty(
      "--preview-height",
      Math.max(384, session.scene.height) + "px",
    );
    $("simulator").hidden = false;
    $("deviceKind").onchange();
    iframe.hidden = false;
    iframe.srcdoc = body.replace("<title>", '<meta name="as3-preview"><title>');
  }
  $("test").onclick = () => compile(false);
  let pendingAudioProfiles;
  function publishSettings() {
    const sounds = Object.entries(session.scene.sounds ?? {});
    $("publishSound").hidden = !sounds.length;
    const fields = $("publishProfiles");
    fields.replaceChildren();
    pendingAudioProfiles = structuredClone(session.doc.audioProfiles ?? {event:"source",stream:"source",assets:{}});
    const profiles = pendingAudioProfiles;
    function field(name, key, asset) {
      const label = document.createElement("label");
      label.textContent = name;
      const select = document.createElement("select");
      if (asset) select.add(new Option("Use document settings", ""));
      select.add(new Option("Keep source", "source"));
      select.add(new Option("MP3 · Mono · 22.05 kHz · 48 kbps", "voice"));
      select.add(new Option("MP3 · Stereo · 44.1 kHz · 128 kbps", "balanced"));
      select.add(new Option("MP3 · Stereo · 44.1 kHz · 192 kbps", "high"));
      select.setAttribute("aria-label", name);
      const target = asset ? profiles.assets : profiles;
      select.value = Object.hasOwn(target,key) ? target[key] : "";
      select.onchange = () => {
        if (select.value) Object.defineProperty(target,key,{value:select.value,enumerable:true,configurable:true});
        else delete target[key];
      };
      label.append(select);
      fields.append(label);
    }
    field("Event audio", "event", false);
    field("Stream audio", "stream", false);
    for (const [id, sound] of sounds) field("Override " + sound.name, id, true);
  }
  $("publish").onclick = () => {
    publishSettings();
    stop();
    $("publishName").textContent = session.doc.name;
    $("publishDialog").showModal();
  };
  $("publishForm").onsubmit = () => {
    $("publishDialog").close();
    const settings = pendingAudioProfiles;
    const next = settings.event === "source" && settings.stream === "source" &&
      !Object.keys(settings.assets).length ? undefined : settings;
    if (JSON.stringify(next) !== JSON.stringify(session.doc.audioProfiles)) {
      checkpoint("Set publish audio");
      session.doc.audioProfiles = next;
      refresh();
    }
    compile(true);
  };
  return { openActions, compile };
}
