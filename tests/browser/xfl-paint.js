import assert from "node:assert/strict";
export async function checkXflPaint(page) {
  const result=await page.evaluate(async()=>{
    const {readFolder}=await import("/xfl.js");
    const {pose,placementMatrix,graphicFrame}=await import("/player.js");
    const file=(name,text)=>Object.assign(new Blob([text]),{webkitRelativePath:"Artwork/"+name});
    const ns='xmlns="http://ns.adobe.com/xfl/2008/"';
    const timeline=body=>"<DOMTimeline><layers>"+body+"</layers></DOMTimeline>";
    const layer=(frames,attrs="")=>"<DOMLayer "+attrs+"><frames>"+frames+"</frames></DOMLayer>";
    const frame=(n,content,attrs="")=>'<DOMFrame index="'+n+'" '+attrs+'><elements>'+content+'</elements></DOMFrame>';
    const inst=(name,matrix,ink="",extra="")=>'<DOMSymbolInstance libraryItemName="Art" name="'+name+'" symbolType="graphic" '+extra+'><matrix><Matrix '+matrix+'/></matrix>'+ink+'</DOMSymbolInstance>';
    const tint='<color><Color tintMultiplier="1" tintColor="#00ff00"/></color>';
    const gradient='<DOMShape><fills><FillStyle index="1"><LinearGradient><GradientEntry color="#ff0000" ratio="0"/><GradientEntry color="#00ff00" ratio="0.4" alpha="0.3"/><GradientEntry color="#0000ff" ratio="1"/></LinearGradient></FillStyle></fills><edges><Edge fillStyle1="1" edges="!0 0|400 0|400 400|0 400|0 0"/></edges></DOMShape>';
    const ramp='<GradientEntry color="#999999" ratio="1"/><GradientEntry ratio="0" alpha="0.2"/>';
    const fx='<filters><BlurFilter blurX="4" blurY="8" enabled="false"/><GlowFilter alpha=".6" inner="true" knockout="true"/>'+
      '<DropShadowFilter angle="90" distance="8" strength="2" color="#ff0000"/>'+
      '<BevelFilter shadowColor="#222222" highlightAlpha=".5" type="full" strength="2" quality="3"/>'+
      '<GradientGlowFilter>'+ramp+'</GradientGlowFilter><GradientBevelFilter>'+ramp+'</GradientBevelFilter>'+
      '<AdjustColorFilter contrast="-10" saturation="25" hue="30"/><OtherFilter/><GradientGlowFilter/></filters>';
    const frames=frame(0,inst("first",'a="2" b="1" c="3" d="-2"',tint+fx,'blendMode="multiply" loop="play once" firstFrame="1"'),'duration="3" tweenType="motion"')+
      frame(3,inst("next",'',"",'blendMode="normal" firstFrame="11"'),'duration="3" tweenType="motion"')+
      frame(6,inst("last",'c="0.5"',tint,'blendMode="unknown"'));
    const base=timeline(layer(frames)+layer(frame(0,'<DOMGroup name="group"><members>'+inst("flat",'a="0" c="-2" d="0"','<color><Color brightness="-0.5"/></color>')+'</members></DOMGroup>'),'locked="true" layerType="guide"'));
    const doc=await readFolder([
      file("DOMDocument.xml",'<DOMDocument '+ns+' frameRate="24"><symbols><Include href="Art.xml"/></symbols><timelines>'+base+'</timelines></DOMDocument>'),
      file("LIBRARY/Art.xml",'<DOMSymbolItem '+ns+' name="Art"><timeline>'+timeline(layer(frame(0,gradient,'duration="4"')))+'</timeline></DOMSymbolItem>'),
    ],"Artwork");
    const symbols=doc.scene.symbols;
    const [group,p,q]=symbols.scene.children;
    const flat=symbols[group.symbol].children[0];
    const coeff=p=>Array.from(placementMatrix(p,p).toFloat64Array()).filter((_,i)=>[0,1,4,5].includes(i)).map(n=>Math.round(n*1000)/1000+0);
    return {limited:q.start,effects:p.effect,blend:p.blendMode,warnings:doc.legacy.warnings,first:coeff(p),flat:coeff(flat),locked:group.locked,guide:group.guide,
      mult:flat.colorEffect.values[0],clock:[1,2,3,4].map(n=>graphicFrame(p,n,4)),
      middle:Object.values(symbols).find(d=>d.gradientStops).gradientStops[1],
      forward:pose(p,2).colorEffect.values[5],back:pose(q,5).colorEffect.values[5],
      skew:pose(q,5).shearX};
  });
  const [blur,glow,shadow,bevel,gradient,relief,adjust] = result.effects;
  assert.equal(result.limited,4);
  assert.equal(result.blend,"multiply");
  assert.deepEqual(result.effects.map(f=>f.type),["blur","glow","shadow","bevel","gradientGlow","gradientBevel","color"]);
  assert.deepEqual([blur.radius,blur.radiusY,blur.disabled,glow.color,shadow.y,shadow.color],[2,4,true,"#ffffff",8,"#ff0000"]);
  assert.deepEqual([glow.opacity,glow.region,glow.knockout,shadow.strength],[60,"inner",true,200]);
  assert(Math.abs(shadow.x)<1e-8);
  assert.deepEqual([bevel.gradientStops[0].color,bevel.gradientStops[1].alpha,bevel.region,bevel.strength,bevel.quality],["#222222",.5,"full",200,"3"]);
  assert.deepEqual(gradient.gradientStops,relief.gradientStops);
  assert.deepEqual(gradient.gradientStops[0],{offset:0,color:"#000000",alpha:.2});
  assert.deepEqual([adjust.contrast,adjust.saturation,adjust.hue],[90,125,30]);
  assert.deepEqual(result.warnings,["Unsupported filter skipped","Unsupported filter gradient skipped","Unsupported blend mode","First frame outside symbol timeline: next"]);
  assert.deepEqual(result.first,[2,1,3,-2]);
  assert.deepEqual(result.flat,[0,0,-2,0]);
  assert(result.locked && result.guide);
  assert.equal(result.mult,50);
  assert.deepEqual(result.clock,[2,3,4,4]);
  assert.deepEqual(result.middle,{color:"#00ff00",offset:0.4,alpha:0.3});
  assert.equal(result.forward,170);
  assert.equal(result.back,85);
  assert.equal(result.skew,1/6);
}
