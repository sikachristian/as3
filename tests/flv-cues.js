import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { flvCues } from "../tools/flv-cues.js";
import { importVideo } from "../tools/import-video.js";

const join = (...items) => Buffer.concat(items);
const byte = (...values) => Buffer.from(values);
const key = (s) => join(byte(0, Buffer.byteLength(s)), Buffer.from(s));
function encode(value) {
  if (typeof value === "string") return join(byte(2), key(value));
  if (typeof value === "number") {
    const b = Buffer.alloc(9);
    b.writeDoubleBE(value, 1);
    return b;
  }
  if (Array.isArray(value))
    return join(byte(10, 0, 0, 0, value.length), ...value.map(encode));
  return join(byte(3), ...Object.entries(value).map(([k,v]) => join(key(k),encode(v))),byte(0,0,9));
}
function tag(name, value) {
  const data = join(encode(name),encode(value));
  const header = Buffer.alloc(11);
  header[0] = 18;
  header.writeUIntBE(data.length,1,3);
  const previous = Buffer.alloc(4);
  previous.writeUInt32BE(data.length+11);
  return join(header,data,previous);
}
const source = execFileSync("ffmpeg", [
  "-v","error","-f","lavfi","-i","color=red:s=48x48:r=10:d=1",
  "-c:v","flv","-f","flv","pipe:1",
]);
const start = {name:"Scene one", time:0, type:"navigation"};
const title = {name:"Caption",time:0.2, type:"event", parameters:{text:"hello",id:42}};
const marked = join(source.subarray(0,13),tag("onMetaData",{cuePoints:[title,start]}),
  tag("onCuePoint",start),tag("onCuePoint",title),source.subarray(13));
const expected = [{...start, frame:1, parameters:{}},{...title,frame:3}];
assert.deepEqual(flvCues(marked,10,10), expected);
assert.deepEqual((await importVideo(marked,10,false)).embeddedCues, expected);
const malformed = tag("onCuePoint",title);
malformed[24] = 255;
assert.deepEqual(flvCues(join(source,malformed,tag("onCuePoint",{time:90,name:"after"}),
 tag("onCuePoint",{name:""}),tag("onCuePoint",title)),10,10),expected.slice(1));
console.log("Embedded FLV events, navigation, duplicates and malformed metadata passed");
