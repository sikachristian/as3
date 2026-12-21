// Synthetic authoring files, no third party project assets.
import { pack } from "./xfl.js";
import { classicTextFile } from "./binary-text.js";
import { field, frame } from "./binary-actions.js";

export function binaryAS1() {
  const file = classicTextFile();
  Buffer.concat([field("Vector::ActionScriptVersion"), field("1")]).copy(
    file,
    3 * 512,
  );
  frame(
    24,
    "intro",
    'stop(); var Msg = "AS1"; if (msg eq "AS1" and not false) trace(MSG add " binary");',
  ).copy(file, 11 * 512 + 1900);
  return file;
}

export function classicXml(version = 2) {
  const ns = 'xmlns="http://ns.adobe.com/xfl/2008/"';
  const settings =
    "<flash_profiles><flash_profile><PublishFlashProperties>" +
    "<ActionScriptVersion>" +
    version +
    "</ActionScriptVersion>" +
    "</PublishFlashProperties></flash_profile></flash_profiles>";
  const script = (code) =>
    "<Actionscript><script><![CDATA[" + code + "]]></script></Actionscript>";
  const rectangle =
    '<DOMShape><fills><FillStyle index="1"><SolidColor color="#009977"/></FillStyle></fills>' +
    '<edges><Edge fillStyle1="1" edges="!0 0|1600 0|1600 1200|0 1200|0 0"/></edges></DOMShape>';
  const symbol =
    "<DOMSymbolItem " +
    ns +
    ' name="Pad"><timeline><DOMTimeline><layers>' +
    '<DOMLayer name="Tile"><frames><DOMFrame index="0">' +
    script('trace("nested pad");') +
    "<elements>" +
    rectangle +
    "</elements></DOMFrame></frames></DOMLayer>" +
    "</layers></DOMTimeline></timeline></DOMSymbolItem>";
  const pad = (name) =>
    '<DOMSymbolInstance name="' +
    name +
    '" libraryItemName="Pad">' +
    '<matrix><Matrix tx="40" ty="30"/></matrix>' +
    script('on (release) { gotoAndStop("target"); }') +
    "</DOMSymbolInstance>";
  const doc =
    "<DOMDocument " +
    ns +
    ' width="320" height="200" frameRate="18">' +
    '<symbols><Include href="Pad.xml"/></symbols><timelines><DOMTimeline><layers>' +
    '<DOMLayer name="Controls"><frames><DOMFrame index="0">' +
    script('stop(); trace("frame ready");') +
    "<elements>" +
    pad("pad") +
    "</elements></DOMFrame>" +
    '<DOMFrame index="1" name="target">' +
    script('trace("target reached"); stop();') +
    "<elements>" +
    pad("pad") +
    "</elements></DOMFrame></frames></DOMLayer></layers>" +
    "</DOMTimeline></timelines></DOMDocument>";
  return [
    ["DOMDocument.xml", doc],
    ["LIBRARY/Pad.xml", symbol],
    ["PublishSettings.xml", settings],
  ];
}
export const zippedAS2 = () => pack(classicXml());
