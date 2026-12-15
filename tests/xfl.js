// A hand-authored, compressed fixture with optional properties omitted.
// Keep this independent of the editor's stored ZIP writer and XML serializer.
import { crc32, deflateRawSync } from "node:zlib";
export function compressedXfl() {
  const ns = 'xmlns="http://ns.adobe.com/xfl/2008/"';
  const records = [
    [
      "DOMDocument.xml",
      `<DOMDocument ${ns} width="320" height="200" frameRate="15"><symbols><Include href="Square.xml"/></symbols><timelines><DOMTimeline><layers><DOMLayer name="actor"><frames><DOMFrame index="0" duration="4"><elements><DOMSymbolInstance libraryItemName="Square"/></elements></DOMFrame></frames></DOMLayer></layers></DOMTimeline></timelines></DOMDocument>`,
    ],
    [
      "LIBRARY/Square.xml",
      `<DOMSymbolItem ${ns} name="Square"><timeline><DOMTimeline><layers><DOMLayer><frames><DOMFrame index="0"><elements><DOMShape><fills><FillStyle index="1"><SolidColor color="#113355"/></FillStyle></fills><edges><Edge fillStyle1="1" edges="!0 0|400 0|400 400|0 400|0 0"/></edges></DOMShape></elements></DOMFrame></frames></DOMLayer></layers></DOMTimeline></timeline></DOMSymbolItem>`,
    ],
  ];
  return pack(records);
}

// Synthetic CS6-style archive with 20 shared symbols and one stage.
// The stage omits the default height. Publish settings are not XFL.
export function nestedXfl() {
  const ns = 'xmlns="http://ns.adobe.com/xfl/2008/"';
  const timeline = (content) =>
    `<DOMTimeline><layers><DOMLayer name="Layer 1"><frames><DOMFrame index="0"><elements>${content}</elements></DOMFrame></frames></DOMLayer></layers></DOMTimeline>`;
  const ids = Array.from({ length: 20 }, (_, i) => i);
  const links = ids.map((i) => `<Include href="Icon ${i}.xml"/>`).join("");
  const stage =
    ids
      .slice(1)
      .map(
        (i) =>
          `<DOMSymbolInstance name="button${i}" libraryItemName="Icon ${i}"><matrix><Matrix tx="${i * 12}" ty="20" a="-1"/></matrix></DOMSymbolInstance>`,
      )
      .join("") +
    '<DOMDynamicText name="trackTitle" width="120" height="24"><textRuns><DOMTextRun><characters>Title</characters></DOMTextRun></textRuns></DOMDynamicText>';
  const shape =
    '<DOMShape><fills><FillStyle index="1"><LinearGradient><GradientEntry color="#abcdef"/><GradientEntry color="#123456"/></LinearGradient></FillStyle></fills><edges><Edge fillStyle1="1" edges="! 0 0| 200 0[ 200 200 0 200| 0 0"/></edges></DOMShape>';
  const child =
    '<DOMSymbolInstance libraryItemName="Icon 0"><color><Color alphaMultiplier="0.5"/></color></DOMSymbolInstance>';
  return pack([
    ["PublishSettings.xml", "<flash_profiles/>"],
    ["LIBRARY/", ""],
    [
      "DOMDocument.xml",
      `<DOMDocument ${ns} width="320" frameRate="30"><fonts><DOMFontItem/></fonts><symbols>${links}</symbols><timelines>${timeline(stage)}</timelines></DOMDocument>`,
    ],
    ...ids.map((i) => [
      `LIBRARY/Icon ${i}.xml`,
      `<DOMSymbolItem ${ns} name="Icon ${i}"><timeline>${timeline(i ? child : shape)}</timeline></DOMSymbolItem>`,
    ]),
  ]);
}

// Typical CS5 game sources include a sound, inert frame code, groups
// with repeated matrices, and a repeated move before each edge.
export function timelineXfl() {
  const matrix = '<matrix><Matrix tx="12" ty="18"/></matrix>';
  const shape = `<DOMShape>${matrix}<fills><FillStyle index="1"><SolidColor color="#cc33ee"/></FillStyle></fills><edges><Edge fillStyle1="1" edges="!0 0S2|200 0!200 0[200 200 0 200!0 200|0 0"/></edges></DOMShape>`;
  return pack([
    [
      "DOMDocument.xml",
      `<DOMDocument xmlns="http://ns.adobe.com/xfl/2008/" width="800" height="650" frameRate="60"><media><DOMSoundItem name="coin.wav"/></media><timelines><DOMTimeline><layers><DOMLayer name="Level art"><frames>
      <DOMFrame index="0"><Actionscript><script><![CDATA[stop();]]></script></Actionscript><elements/></DOMFrame>
      <DOMFrame index="1" name="menu" duration="2"><elements><DOMGroup>${matrix}<members>${shape}</members></DOMGroup></elements></DOMFrame>
      </frames></DOMLayer></layers></DOMTimeline></timelines></DOMDocument>`,
    ],
    ["LIBRARY/coin.wav", "unused data"],
  ]);
}

export function pack(records) {
  const locals = [],
    directory = [];
  let offset = 0;
  for (const [name, source, stored = false] of records) {
    const file = Buffer.from(name),
      bytes = Buffer.from(source),
      compressed = stored ? bytes : deflateRawSync(bytes);
    const local = Buffer.alloc(30),
      central = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(stored ? 0 : 8, 8);
    local.writeUInt32LE(crc32(bytes), 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(bytes.length, 22);
    local.writeUInt16LE(file.length, 26);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20, 4);
    local.copy(central, 6, 4);
    central.writeUInt32LE(offset, 42);
    locals.push(local, file, compressed);
    directory.push(central, file);
    offset += 30 + file.length + compressed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(records.length, 8);
  end.writeUInt16LE(records.length, 10);
  end.writeUInt32LE(Buffer.concat(directory).length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...directory, end]);
}
