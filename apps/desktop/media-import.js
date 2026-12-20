import { bitmapSize, decodeBitmap } from "./player.js";
import { instanceName } from "./import-names.js";

export async function readImage(file, decode = true) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const [width, height] = bitmapSize(bytes);
  let raw = "";
  for (let i = 0; i < bytes.length; i += 32768)
    raw += String.fromCharCode(...bytes.subarray(i, i + 32768));
  const bitmap = btoa(raw);
  return {
    bitmap,
    width,
    height,
    image: decode ? await decodeBitmap(bitmap) : null,
  };
}

export function setupMediaImports(session, { $, note, checkpoint, place, refresh }) {
  // GIF timestamps are in microseconds. Sample the frame visible at each
  // document tick, never round a frame delay before accumulating the next.
  function gifExposures(drawings, fps, repeats, available) {
    // GIF can only encode integer centiseconds. Recognize a constant-rate
    // export by checking every cumulative boundary against that resolution.
    // At 24 fps the 3rd boundary is 130 ms instead of 125 ms, for example.
    const stops = drawings.map(d => d.end * fps);
    if (stops.every((end, i) => Math.abs(end - (i+1)*1e6) <= 5000*fps))
      for (let i=0; i<stops.length; i++) stops[i] = (i+1)*1e6;
    const period = stops.at(-1);
    const loop = repeats === Infinity;
    let frames = Math.ceil((period * (loop ? 1 : repeats + 1)) / 1e6);
    // A fractional number of document frames in a looping GIF accumulates
    // phase. Sample through the existing timeline or until both clocks align.
    if (loop && period % 1e6) {
      const limit = Math.round(period);
      let a = limit,
        b = 1e6;
      while (b) [a, b] = [b, a % b];
      frames = Math.min(limit / a, Math.max(frames, available));
    }
    if (frames > 2000) throw Error("GIF exceeds 2,000 timeline frames.");
    const children = [];
    let index = 0,
      previous = -1;
    for (let n = 0; n < frames; n++) {
      const time = (n * 1e6) % period;
      if (time < previous) index = 0;
      previous = time;
      while (time >= stops[index]) index++;
      const { symbol, title } = drawings[index];
      if (children.at(-1)?.symbol === symbol) children.at(-1).show[1]++;
      else
        children.push({
          symbol,
          name: "drawing" + (n + 1),
          layerName: title,
          show: [n + 1, n + 1],
        });
    }
    return { frames, children, registration: { sync: loop ? "loop" : "once" } };
  }
  async function importGif(file) {
    if (!window.ImageDecoder)
      throw Error("GIF import requires WebCodecs ImageDecoder.");
    if (file.size > 48 * 1024 * 1024) throw Error("Choose a GIF under 48 MiB.");
    const timeline = session.root,
      start = session.frame,
      fps = session.scene.fps;
    const data = await file.arrayBuffer();
    const [w, h] = bitmapSize(data);
    const decoder = new ImageDecoder({
      data,
      type: "image/gif",
      preferAnimation: true,
    });
    const pending = new Map();
    try {
      await decoder.tracks.ready;
      const { frameCount, repetitionCount } = decoder.tracks.selectedTrack;
      if (frameCount > 1200 || frameCount * w * h > 128000000)
        throw Error(
          "Choose at most 1,200 GIF drawings and 128 megapixels total.",
        );
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.globalCompositeOperation = "copy";
      const drawings = [],
        defs = {};
      let end = 0,
        size = JSON.stringify(session.doc).length;
      for (let i = 0; i < frameCount; i++) {
        // The native decoder returns a complete presentation frame including
        // transparency, subrectangles and restore-background/previous disposal.
        const { image } = await decoder.decode({ frameIndex: i });
        try {
          ctx.drawImage(image, 0, 0);
          // Unspecified GIF delays use 100 ms. Keep explicit 10 ms frames.
          end += image.duration || 100000;
        } finally {
          image.close();
        }
        const bitmap = canvas.toDataURL().split(",")[1];
        size += bitmap.length;
        if (size > 64 * 1024 * 1024)
          throw Error("GIF frames exceed the 64 MiB project limit.");
        if (!pending.has(bitmap) && !session.images.has(bitmap))
          pending.set(bitmap, await decodeBitmap(bitmap));
        const symbol = "image" + crypto.randomUUID().slice(0, 10);
        const title = file.name + " · " + (i + 1);
        defs[symbol] = {
          kind: "bitmap",
          title,
          libraryPath: file.name,
          bitmap,
          w,
          h,
          frames: 1,
        };
        drawings.push({ symbol, title, end });
      }
      if (timeline !== session.root || fps !== session.scene.fps || start !== session.frame)
        throw Error("Timeline changed during import. Reopen the GIF.");
      const graphic = gifExposures(
        drawings,
        fps,
        repetitionCount,
        session.root.frames - start + 1,
      );
      const last = start + graphic.frames - 1;
      if (last > (session.root.stateButton ? 4 : 2000))
        throw Error("The GIF does not fit from this frame.");
      const id = "animation" + crypto.randomUUID().slice(0, 10);
      defs[id] = { title: file.name, w, h, ...graphic };
      checkpoint("Import GIF");
      Object.assign(session.scene.symbols, defs);
      for (const [key, image] of pending) session.images.set(key, image);
      pending.clear();
      session.root.frames = Math.max(session.root.frames, last);
      place(id, false, 0, 0, start);
      note(
        "Imported GIF · " +
          frameCount +
          " drawings · " +
          graphic.frames +
          " frames.",
      );
    } finally {
      decoder.close();
      for (const image of pending.values()) image.close();
    }
  }
  function sequenceDialog(files) {
    const list = files.map((file) => {
      const match = /^(.*?)(\d+)\.(?:png|jpe?g)$/i.exec(file.name);
      if (!match) throw Error("Select files ending in frame numbers, such as walk01.png.");
      return { file, prefix: match[1], number: Number(match[2]) };
    }).sort((a, b) => a.number - b.number);
    const first = list[0];
    const length = list.at(-1).number - first.number + 1;
    if (list.some((entry, i) =>
      !Number.isSafeInteger(entry.number) || entry.prefix !== first.prefix ||
      entry.number === list[i-1]?.number))
      throw Error("Use one filename prefix and distinct frame numbers.");
    if (list.length > 1200 || files.reduce((n, file) => n + file.size, 0) > 48 * 1024 * 1024)
      throw Error("Choose at most 1,200 images and 48 MiB.");
    const dialog = $("sequenceDialog");
    const start = session.frame;
    const before = JSON.stringify(session.doc);
    const timeline = session.root;
    $("sequenceTitle").textContent = first.file.name + " → " + list.at(-1).file.name;
    $("sequenceInfo").textContent = list.length + " images · " + (length - list.length) + " missing numbers · start at frame " + start;
    $("sequenceError").textContent = "";
    $("sequenceApply").onclick = async () => {
      const compact = $("sequenceGaps").value === "compact";
      const frames = compact ? list.length : length;
      const library = $("sequenceLibrary").checked;
      const scale = $("sequenceFit").checked;
      const pending = [];
      $("sequenceApply").disabled = true;
      try {
        if (frames > 1200) throw Error("Select Skip gaps for a sequence over 1,200 frames.");
        let pixels = 0;
        for (const {file,number} of list) {
          const {bitmap,width,height} = await readImage(file, false);
          pending.push({bitmap,width,height,image:null,file,number});
          if (!dialog.open) return;
          pixels += width * height;
          if (pixels > 128000000) throw Error("Use at most 128 megapixels across the sequence.");
        }
        pixels = 0;
        let width = 0, height = 0;
        for (const item of pending) {
          item.image = await decodeBitmap(item.bitmap);
          if (!dialog.open) return;
          pixels += item.image.width * item.image.height;
          if (pixels > 128000000) throw Error("Use at most 128 megapixels across the sequence.");
          width = Math.max(width,item.image.width);
          height = Math.max(height,item.image.height);
        }
        if (timeline !== session.root || before !== JSON.stringify(session.doc))
          throw Error("Timeline changed during import. Reopen the sequence.");
        const factor = scale ? Math.min(session.scene.width / width,session.scene.height / height) : 1;
        const children = [];
        checkpoint("Import image sequence");
        for (const [i,{bitmap,image,file,number}] of pending.entries()) {
          const id = "image" + crypto.randomUUID().slice(0,8);
          session.images.set(bitmap,image);
          session.scene.symbols[id] = {
            kind:"bitmap",title:file.name,frames:1,bitmap,
            w:image.width * factor,h:image.height * factor,
          };
          const at = compact ? i+1 : number - first.number + 1;
          children.push({symbol:id,name:"drawing"+at,layerName:file.name,show:[at,at]});
        }
        if ($("sequenceGaps").value === "hold")
          for (let i=1;i<children.length;i++)
            children[i-1].show[1] = children[i].show[0]-1;
        const id = "sequence" + crypto.randomUUID().slice(0,8);
        session.scene.symbols[id] = {title:first.prefix || "Sequence",children,frames,
          w:width*factor,h:height*factor,registration:{sync:"once"}};
        dialog.close();
        if (library) refresh();
        else {
          session.root.frames = Math.max(session.root.frames,start+frames-1);
          place(id,false,0,0,start);
        }
        note("Imported " + files.length + " drawings across " + frames + " frames.");
      } catch (err) {
        $("sequenceError").textContent = err.message;
      } finally {
        $("sequenceApply").disabled = false;
        for (const {bitmap,image} of pending)
          if (image && session.images.get(bitmap) !== image) image.close();
      }
    };
    dialog.showModal();
  }
  // Decode only selected bitmap planes after validating their own bounds.
  // Photoshop group and mask dimensions are independent of the canvas size.
  function psdDialog(file, psd, reader) {
    if (psd.bitsPerChannel !== 8 || psd.colorMode !== 3)
      throw Error("Save as an 8-bit RGB Photoshop document.");
    let pixels = 0, count = 0;
    function limit(w, h) {
      pixels += w * h;
      if (w < 0 || h < 0 || w > 8192 || h > 8192 || pixels > 64000000)
        throw Error("Photoshop image exceeds 8,192 px per side or 64 megapixels total.");
    }
    limit(psd.width, psd.height);
    const rows = [];
    function visit(layer, parents) {
      if (++count > 256) throw Error("Choose a Photoshop file with at most 256 layers.");
      for (const plane of [layer, layer.mask, layer.realMask])
        if (plane) limit(plane.right - plane.left, plane.bottom - plane.top);
      if (layer.children) {
        for (const child of layer.children) visit(child, [...parents, layer]);
        return;
      }
      const label = document.createElement("label");
      const check = document.createElement("input");
      check.type = "checkbox";
      check.checked = layer.right>layer.left && !layer.hidden && !parents.some(p => p.hidden);
      const path = parents.map(p => p.name).join("/");
      const name = layer.name || "Layer " + count;
      label.append(check, [path, name].filter(Boolean).join("/") +
        (layer.text ? " · Text" : "") + (layer.mask ? " · Mask" : ""));
      rows.push({ layer, check, name, path, label, parents });
    }
    for (const layer of psd.children) visit(layer, []);
    const dialog = $("psdDialog");
    $("psdLayers").replaceChildren(...rows.map(r => r.label).reverse());
    $("psdSummary").textContent = file.name + " · " + psd.width + " × " + psd.height;
    $("psdLayout").value = rows.some(({layer})=>layer.right>layer.left) ? "layers" : "composite";
    $("psdEditable").checked = false;
    $("psdError").textContent = "";
    const before = JSON.stringify(session.doc);
    const owner = session.root;
    dialog.onclose = () => {
      $("psdLayers").replaceChildren();
      $("psdApply").onclick = null;
      dialog.onclose = null;
    };
    $("psdApply").onclick = async () => {
      const layout = $("psdLayout").value;
      const composite = layout === "composite";
      const selection = composite
        ? [{ name:file.name, layer:{left:0,top:0,opacity:1}, path:"", parents:[] }]
        : rows.filter(row => row.check.checked);
      const defs = {}, children = [], cache = new Map();
      const currentImport = dialog.onclose;
      const editable = $("psdEditable").checked;
      $("psdApply").disabled = true;
      try {
        if (!selection.length) throw Error("Select at least one layer.");
        for (const { layer, name, path, parents } of selection) {
          const id = "ps" + crypto.randomUUID().slice(0, 10);
          const d = defs[id] = {frames:1, title:name, libraryPath:[file.name,path].filter(Boolean).join("/")};
          if (editable && layer.text && !layer.mask) {
            const text = layer.text;
            const style = text.style;
            const font = style.font.name;
            const color = style.fillColor;
            if (!Number.isFinite(style.fontSize) || style.fontSize <= 0 || style.fontSize > 1024 || ![color.r,color.g,color.b].every(Number.isFinite))
              throw Error("Use rasterized text for " + name + ".");
            Object.assign(d, {
              field:"output", canvasText:true, text:text.text, mode:"multiline",
              w:Math.max(1,layer.right - layer.left), h:Math.max(1,layer.bottom - layer.top),
              font:JSON.stringify(font) + ", sans-serif", size:style.fontSize,
              ink:"#"+[color.r,color.g,color.b].map(n => Math.round(n).toString(16).padStart(2,"0")).join(""),
              weight:/bold/i.test(font) ? 700 : 400, align:"left",
            });
          } else {
            const data = composite ? reader.getCompositeImageData(psd) : reader.getLayerImageData(layer);
            if (!data) throw Error("No saved pixels for " + name + ". Choose another layer or the composite.");
            const mask = layer.mask;
            if (mask && !mask.disabled) {
              const m = reader.getLayerMaskImageData(layer);
              for (let y=0; y<data.height; y++) for (let x=0; x<data.width; x++) {
                const u=x+layer.left-mask.left, v=y+layer.top-mask.top;
                const gray = u>=0 && v>=0 && u<m.width && v<m.height
                  ? m.data[(v*m.width+u)*4] : mask.defaultColor;
                data.data[(y*data.width+x)*4+3] *= gray / 255;
              }
            }
            const c = document.createElement("canvas");
            d.w = c.width = data.width;
            d.h = c.height = data.height;
            c.getContext("2d").putImageData(data,0,0);
            d.kind = "bitmap";
            d.bitmap = c.toDataURL().split(",")[1];
            cache.set(d.bitmap,await decodeBitmap(d.bitmap));
          }
          const blend = layer.blendMode;
          const placement = {
            symbol:id, name:instanceName(name,children), layerName:name,
            x:layer.left, y:layer.top, alpha:parents.reduce((a,p)=>a*p.opacity,layer.opacity),
          };
          if (["multiply","screen","overlay","lighten","darken","difference"].includes(blend))
            placement.blendMode=blend;
          if (layout==="frames") placement.show=[children.length+1,children.length+1];
          children.push(placement);
        }
        if (!dialog.open || currentImport !== dialog.onclose || session.root !== owner || JSON.stringify(session.doc)!==before)
          throw Error("Document changed. Reopen the Photoshop file.");
        const id = "psd"+crypto.randomUUID().slice(0,10);
        const frames = layout==="frames" ? children.length : 1;
        defs[id] = { title:file.name, w:psd.width, h:psd.height, frontFirst:true, children, frames };
        checkpoint("Import Photoshop layers");
        Object.assign(session.scene.symbols,defs);
        for (const [key,value] of cache) session.images.set(key,value);
        const p = { name:instanceName(file.name,session.items), symbol:id, sync:"once" };
        session.root.frames = Math.max(session.root.frames,session.frame + frames - 1);
        if (session.frame>1) p.show=[session.frame,session.root.frames];
        session.selected=session.items.push(p)-1;
        dialog.close();
        refresh();
      } catch(e) {
        for (const image of cache.values()) image.close();
        $("psdError").textContent=e.message;
      } finally {
        $("psdApply").disabled = false;
      }
    };
    dialog.showModal();
  }
  $("importSvg").onclick = () => $("svgFile").click();
  $("svgFile").onchange = async (e) => {
    const file = e.target.files[0], owner = session.root;
    e.target.value = "";
    try {
      if (file.size > 2 * 1024 * 1024) throw Error("Choose an SVG under 2 MiB.");
      const { readSvg } = await import("./svg-import.js");
      const { id, defs, count, warnings } = readSvg(await file.text(), file.name);
      if (owner !== session.root) throw Error("Document changed. Reopen the SVG file.");
      checkpoint();
      Object.assign(session.scene.symbols, defs);
      const p = { name: instanceName(file.name, session.items), symbol: id };
      if (session.frame > 1) p.show = [session.frame, session.root.frames];
      session.selected = session.items.push(p) - 1;
      refresh();
      note("Imported SVG · " + count + " layers" +
        (warnings.length ? " · " + warnings.join("; ") : ""));
    } catch (error) {
      note("SVG import failed. " + error.message);
    }
  };
  $("importPsd").onclick = () => $("psdFile").click();
  $("psdFile").onchange = async (e) => {
    const file=e.target.files[0];
    e.target.value="";
    try {
      if(file.size > 48*1024*1024) throw Error("Choose a PSD under 48 MiB.");
      await import("/ag-psd.js");
      const reader=window.agPsd;
      const psd=reader.readPsd(await file.arrayBuffer(), {
        useRawData:true, useRawThumbnail:true, skipThumbnail:true, totalMemoryLimit:128*1024*1024,
      });
      psdDialog(file,psd,reader);
    } catch(error) {
      note("PSD import failed. " + error.message);
    }
  };
  $("importImage").onclick = () => $("imageFile").click();
  $("imageFile").onchange = async (e) => {
    const files = Array.from(e.target.files), file = files[0];
    e.target.value = "";
    try {
      if (files.length > 1) return sequenceDialog(files);
      if (file.type === "image/gif" || /\.gif$/i.test(file.name))
        return await importGif(file);
      if (file.size * 1.34 + JSON.stringify(session.doc).length > 3500000)
        throw Error("Image exceeds local project size limit.");
      const { bitmap, image } = await readImage(file);
      const id = "image" + crypto.randomUUID().slice(0, 8);
      const factor = Math.min(
        1,
        (session.scene.width * 0.8) / image.width,
        (session.scene.height * 0.8) / image.height,
      );
      checkpoint("Import image");
      session.images.set(bitmap, image);
      session.scene.symbols[id] = {
        kind: "bitmap",
        title: file.name,
        frames: 1,
        bitmap,
        w: Math.round(image.width * factor),
        h: Math.round(image.height * factor),
      };
      place(id, false);
    } catch (error) {
      note("Image import failed. " + error.message);
    }
  };
  $("kit").onclick = () => {
    $("kitForm").reset();
    $("kitName").textContent = "Choose a kit JSON file";
    $("kitError").textContent = "";
    $("asClip").checked = $("linkedKit").checked;
    $("kitDialog").showModal();
  };
  $("kitFile").onchange = () => {
    $("kitName").textContent = $("kitFile").files[0].name;
    $("kitError").textContent = "";
  };
  $("kitForm").onsubmit = async (e) => {
    e.preventDefault();
    const selectedFile = $("kitFile").files[0];
    $("confirmkit").disabled = true;
    try {
      const [text, { readKit }] = await Promise.all([
        selectedFile.text(),
        import("./figma.js"),
      ]);
      const { kit, warnings } = readKit(JSON.parse(text));
      if (!$("kitDialog").open || selectedFile !== $("kitFile").files[0]) return;
      checkpoint("Import Figma kit");
      $("linkedKit").checked = $("asClip").checked;
      $("kitDialog").close();
      session.doc.kit = [...(session.doc.kit ?? []), ...kit];
      $("libraryTab").click();
      refresh();
      note(
        "Library updated · " +
          kit.length +
          " Figma entries. Layout frozen, system fonts. " +
          warnings.join(" / "),
      );
      $("note").title = $("note").textContent;
      $("library").lastChild.scrollIntoView({ block: "nearest" });
    } catch (err) {
      $("kitError").textContent = err.message;
    } finally {
      $("confirmkit").disabled = false;
    }
  };
}
