import assert from "node:assert/strict";

export async function checkXflMarks(page) {
  const result = await page.evaluate(async () => {
    const { writeXfl, readFolder } = await import("/xfl.js");
    const { pose, placementMatrix, sceneList, frameLabels } = await import("/player.js");
    const anchor = { type:"anchor", text:"Landing" };
    const comment = { type:"comment", text:'Check "A" & <B>' };
    const base = { symbol:"art", name:"box", locked:true, shearX:0.5, frameMarkers:{ 2:comment, 3:anchor } };
    const root = { frames:4, labels:{ intro:2 }, sceneStarts:{ 1:"First", 3:"Next" },
      art:[["rect",0,0,100,100,"#ffffff"]], children:[base,{ name:"back", symbol:"art", guide:true, hidden:true }] };
    const scene = { fps:23.976, width:100, height:100, root:"scene",
      symbols:{scene:root,art:{kind:"rect",fill:"#ff0000",w:10,h:10}} };
    const write = () => writeXfl({actions:{},scene}, pose, placementMatrix, sceneList(root));
    const read = async files => {
      const doc = await readFolder(files.map(([path,data]) =>
        Object.assign(new Blob([data]), {webkitRelativePath:"Markers/"+path})), "Main");
      return doc.scene.symbols.scene;
    };
    const saved = await read(write());
    root.children.pop();
    let conflict;
    try { write(); } catch(e) { conflict=e.message; }
    const single = '<DOMLayer><frames><DOMFrame name="Target" labelType="anchor"><elements>'+
      '<DOMShape><fills><FillStyle index="1"><SolidColor color="#ff0000"/></FillStyle></fills>'+
      '<edges><Edge fillStyle1="1" edges="!0 0|200 0|200 200|0 200|0 0"/></edges></DOMShape>'+
      '</elements></DOMFrame></frames></DOMLayer>';
    const notes = '<DOMLayer><frames><DOMFrame name="Review" labelType="comment"><elements/></DOMFrame></frames></DOMLayer>';
    const extra = (media,layers) => read([["DOMDocument.xml",
      '<DOMDocument xmlns="http://ns.adobe.com/xfl/2008/" frameRate="24">'+media+
      '<timelines><DOMTimeline><layers>'+layers+'</layers></DOMTimeline></timelines></DOMDocument>']]);
    const vector = await extra("",single.replace("<DOMShape>",'<DOMShape><matrix><Matrix c="0.25"/></matrix>')+notes);
    const legacy = await extra("<media/>",single+notes);
    return { states:[saved.children[0].locked,saved.children[1].guide,saved.children[1].hidden], shear:[saved.children[0].keys[2].shearX,vector.children[1].shearX], labels:frameLabels(saved), marks:saved.children[0].frameMarkers, conflict,
      vector:frameLabels(vector), legacy:frameLabels(legacy), comment:legacy.children[0].frameMarkers[1] };
  });
  assert.deepEqual(result.states,[true,true,true]);
  assert.deepEqual(result.shear,[0.5,0.25]);
  assert.deepEqual(result.labels,{intro:2,Landing:3});
  assert.deepEqual(result.marks,{2:{type:"comment",text:'Check "A" & <B>'},3:{type:"anchor",text:"Landing"}});
  assert.match(result.conflict,/frame 2/);
  assert.deepEqual(result.vector,{Target:1});
  assert.deepEqual(result.legacy,{Target:1});
  assert.deepEqual(result.comment,{type:"comment",text:"Review"});
}
