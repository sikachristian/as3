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
  const locals = [],
    directory = [];
  let offset = 0;
  for (const [name, source] of records) {
    const file = Buffer.from(name),
      bytes = Buffer.from(source),
      compressed = deflateRawSync(bytes);
    const local = Buffer.alloc(30),
      central = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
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
  end.writeUInt16LE(2, 8);
  end.writeUInt16LE(2, 10);
  end.writeUInt32LE(Buffer.concat(directory).length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...directory, end]);
}
