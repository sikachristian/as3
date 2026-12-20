import fl.media.MediaDeck;
import flash.events.Event;
import flash.events.MouseEvent;
import flash.events.KeyboardEvent;
import flash.utils.getTimer;
import flash.display.MovieClip;
import flash.display.Graphics;
import flash.text.TextField;

stop();
if (initialized) return;
initialized = true;
// Keep the root as pointer target across poster, waveform and timeline layers.
this.mouseChildren = false;
var seq:Sequence = new Sequence();
var deck:MediaDeck = new MediaDeck(imported, report, validProject);
var g:Graphics = lanes.graphics;
var hud:Graphics = playheadLayer.graphics;
var palette:Array = [0xc29aff,0x7faeff,0x61d9be,0xeaae65];
var fxNames:Array = ["Cut","Dissolve","Fade in","Wipe"];
var names:Array = ["V2","V1","A1","A2"];
var file:int = -1, filterMode:int = 0, page:int = 0;
var sourceFrame:int = 0, cursor:int = 0, view:int = 0, zoom:Number = 4;
var roll:int = 0, epoch:int = 0, initial:int = 0;
var looping:Boolean = false, snap:Boolean = true, blade:Boolean = false;
var busy:Boolean = false, output:int = 1280;
var marksIn:Array = [], marksOut:Array = [], bin:Array = [];
var mode:String = "";
var originX:Number = 0, originY:Number = 0;
var candidate:Array = [], index:int = -1, mixTrack:int = 0;
var dragChanged:Boolean = false, tip:int = 0;
var toolbar:Array = [152,230,305,373,451,527,627,723,761,799,869,938,1007,1051,1105,1149];

function child(key:String):* { return getChildByName(key); }
function clamp(v:Number, lo:Number, hi:Number):Number { return Math.min(hi, Math.max(lo,v)); }
function distance(n:Number):Number { return n < 0 ? -n : n; }
function digits(n:int):String { return (n < 10 ? "0" : "") + n; }
function clock(n:int):String {
    return digits(int(n/108000))+":"+digits(int(n/1800)%60)+":"+digits(int(n/30)%60)+":"+digits(n%30);
}
function shortName(value:*, width:int):String {
    if (width < 2) return "";
    return value.length > width ? value.substr(0,width-1)+"…" : value;
}
function say(message:String):void { statusLine.text = message; }
function report(message:String, lock:Boolean):void {
    busy = lock;
    say(message);
    if (lock) { roll = 0; mode = ""; }
}
function pause():void { roll = 0; deck.stop(); }
function selectFile(id:int):void {
    pause();
    file = id;
    sourceFrame = marksIn[id];
}
function validProject(data:*, items:Array):Boolean { return seq.valid(data,items); }
function imported(items:Array, data:*):void {
    var count:int = seq.media.length;
    if (data) {
        seq = new Sequence();
        seq.restore(data);
        marksIn = data.ins;
        marksOut = data.outs;
        output = data.width;
        view = 0;
        cursor = 0;
        count = 0;
    }
    seq.media = items;
    for (var i:int = marksIn.length; i < items.length; i++) {
        marksIn.push(0);
        marksOut.push(seq.frames(i));
    }
    file = -1;
    if (items.length) selectFile(Math.min(count,items.length-1));
    sourceFrame = file < 0 ? 0 : marksIn[file];
    filterMode = 0;
    page = int(Math.max(file,0)/5);
    fitTimeline();
    draw();
}
function box(p:Graphics, x:Number, y:Number, w:Number, h:Number, color:uint, alpha:Number = 1, r:int = 0):void {
    if (w <= 0 || h <= 0) return;
    p.beginFill(color,alpha);
    if (r) p.drawRoundRect(x,y,w,h,r,r);
    else p.drawRect(x,y,w,h);
    p.endFill();
}
function wave(id:int,x:Number,y:Number,w:Number,h:Number,color:uint,from:Number,to:Number):void {
    var peaks:Array = seq.media[id].peaks;
    if (!peaks.length) return;
    for (var i:int = 0; i < w-1; i+=3) {
        var level:Number = peaks[int(clamp((from+(to-from)*i/w)*128,0,127))];
        var v:Number = Math.max(1,Math.min(1,level*1.75)*h);
        box(g,x+i,y-v,2,2*v,color,.8);
    }
}
function drawBin():void {
    bin = [];
    var i:int;
    for (i = 0; i < seq.media.length; i++)
        if (!filterMode || (filterMode == 1) == seq.media[i].video) bin.push(i);
    page = Math.min(page, int(Math.max(0,bin.length-1)/5));
    assetCount.text = digits(seq.media.length);
    emptyBin.visible = emptyBinHint.visible = fileHint.visible = !bin.length;
    emptyBin.text = seq.media.length ? "No matches" : "Drop footage or music";
    mediaPage.text = bin.length ? "Page "+(page+1)+" / "+(int((bin.length-1)/5)+1) : "Media library";
    box(g,24+87*filterMode,141,74,2,0x72e2cf);
    for (i=0;i<5;i++) {
        var visibleRow:Boolean = page*5+i < bin.length;
        var thumb:* = child("poster"+i);
        var label:* = child("mediaName"+i);
        var info:* = child("mediaInfo"+i);
        thumb.visible = label.visible = info.visible = visibleRow;
        if (!visibleRow) continue;
        var id:int = bin[page*5+i];
        var row:* = seq.media[id];
        var y:int = 150+59*i;
        box(g,16,y,268,56,id == file ? 0x354355 : 0x222730,1,10);
        if (id == file) box(g,16,y+4,3,48,0x72e2cf);
        label.text = shortName(row.name,18);
        info.text = (row.video ? "VID " : "AUD ")+clock(seq.frames(id));
        thumb.visible = row.video;
        if (row.video) deck.thumbnail(thumb,id);
        else wave(id,26,y+28,78,19,0x72e2cf,0,1);
    }
}
function fitTimeline():void {
    view = 0;
    zoom = Math.min(4, 1220/Math.max(1,seq.end()));
}
function xpos(frame:Number):Number {return 152+(frame-view)*zoom;}
function position(px:Number):int {return Math.max(0,Math.round((px-152)/zoom)+view);}
function ensureVisible():void {
    cursor = int(clamp(cursor,0,2592000));
    if (cursor < view || xpos(cursor) >= 1416) view = Math.max(0,cursor-int(310/zoom));
}
function drawTimeline():void {
    var step:int = 15;
    while (step*zoom < 91) step *= 2;
    var mark:int = int(view/step)*step;
    if (mark < view) mark += step;
    var i:int;
    for(i=0;i<16;i++) {
        var tick:* = child("tick"+i);
        var x:Number = xpos(mark+i*step);
        tick.visible = x <= 1352;
        if (tick.visible) {
            tick.x = x+4;
            var stamp:* = clock(mark+i*step); tick.text = stamp.substr(3);
            box(g,x,589,1,248,0x495365,.7);
            for (var j:int=1;j<5;j++)
                if (x+j*step*zoom/5 < 1416) box(g,x+j*step*zoom/5,591,1,6,0x788395);
        }
    }
    for each (var m:int in seq.markers) {
        x = xpos(m);
        if (x >= 152 && x < 1416) {
            box(g,x-5,555,11,8,0xffaf61,1,4);
            box(g,x,562,1,275,0xffaf61,.6);
        }
    }
    dropHint.visible = !seq.clips.length;
    for(i=0;i<48;i++) {
        var label:* = child("clip"+i);
        label.visible = false;
        if (i >= seq.clips.length) continue;
        var c:Array = seq.clips[i];
        var left:Number = Math.max(152,xpos(c[2]));
        var right:Number = Math.min(1416,xpos(c[2]+c[4]));
        var y:int = 603+c[1]*60;
        var w:Number = right-left-2;
        if (w < 2) continue;
        if (i == seq.selected) box(g,left-1,y-2,w+2,54,0xffffff,1,8);
        box(g,left,y,w,50,palette[c[1]],1,6);
        box(g,left+2,y+11,2,28,0x121a29,.48);
        box(g,right-6,y+11,2,28,0x121a29,.48);
        if (c[5])box(g,left,y,Math.min(w,c[6]*zoom),50,0xffffff,.27,6);
        label.visible = w > 35;
        label.x = left+9;
        label.y = y+1;
        label.text = shortName(seq.media[c[0]].name,int(Math.min(29,(w-21)/8.5)));
        var total:int = seq.frames(c[0]);
        wave(c[0],left+7,y+35,w-14,11,0x22364a,(c[3]+position(left)-c[2])/total,(c[3]+position(right)-c[2])/total);
    }
    box(g,blade?232:154,539,blade?65:68,2,0x72e2cf);
    if (snap)box(g,802,539,58,2,0x72e2cf);
    if (looping)box(g,1077,448,104,2,0x72e2cf);
    var chosen:Array = seq.selected < 0 ? [0,0,0,0,0,0,12,false] : seq.clips[seq.selected];
    transition.text = fxNames[chosen[5]];
    duration.text = chosen[6]+" frames";
    fadeAudio.text = chosen[7] ? "Fade on" : "Audio fade";
}
function drawMixer():void {
    for(var i:int=0;i<4;i++) {
        var x:int = 1220+51*i;
        var y:int = Math.round(310-seq.volumes[i]*120);
        box(g,x+14,y,4,310-y,palette[i]);
        box(g,x+5,y-5,22,10,palette[i],1,4);
        child("volume"+i).text = Math.round(seq.volumes[i]*100)+"%";
        var pan:int = Math.round(seq.pans[i]*100);
        child("balance"+i).text = pan == 0 ? "C" : (pan < 0 ? "L" : "R")+distance(pan);
        box(g,x+4,363,40,3,0x485461);
        box(g,x+20+seq.pans[i]*20,358,8,13,palette[i],1,4);
        if (seq.mute[i])box(g,x,411,22,28,0xbc482f,1,6);
        if (seq.solo[i])box(g,x+24,411,22,28,0x36795c,1,6);
        child("lock"+i).text = seq.locked[i] ? "Locked" : "Lock";
        if (seq.locked[i])box(g,75,614+i*60,60,28,0x754337,1,6);
    }
}
function draw():void {
    g.clear();
    drawBin();
    drawTimeline();
    drawMixer();
    outputSize.text = output == 1280 ? "720p" : (output == 1920 ? "1080p" : "540p");
    pgmLength.text = clock(seq.end());
    srcName.text = file < 0 ? "No clip selected" : shortName(seq.media[file].name,31);
    srcLength.text = file < 0 ? clock(0) : clock(seq.frames(file));
    srcEmpty.visible = file < 0;
    pgmEmpty.visible = !seq.clips.length;
    sourceHint.text = "Set In and Out before adding a clip";
    if (file >= 0) {
        var total:int = seq.frames(file);
        var left:Number = 315+416*marksIn[file]/total;
        var right:Number = 315+416*marksOut[file]/total;
        box(g,left,391,right-left,8,0x86afff);
        sourceHint.text = "In  "+clock(marksIn[file])+"     Out  "+clock(marksOut[file]-1);
        if (!seq.media[file].video)wave(file,335,234,376,83,0x72e2cf,0,1);
    }
    programHint.text = seq.clips.length+(seq.clips.length == 1 ? " clip" : " clips")+"    /    "+seq.markers.length+(seq.markers.length == 1 ? " marker" : " markers")+"    /    30 fps";
}
function preview(which:int):void {
    if (roll == which) { pause(); return; }
    pause();
    if (which == 1) {
        if (file < 0) return;
        if (sourceFrame >= marksOut[file]-1 || sourceFrame < marksIn[file]) sourceFrame = marksIn[file];
        initial = sourceFrame;
        deck.listen([[file,1,0,0,marksOut[file]/30,1,0,0]],initial/30);
    } else {
        if (!seq.end()) { say("Add a clip to the timeline first"); return; }
        if (cursor >= seq.end()-1) cursor = 0;
        initial = cursor;
        deck.listen(seq.soundtrack(),initial/30);
    }
    roll = which;
    epoch = getTimer();
}
function tick(e:Event):void {
    if (busy) return;
    if (roll) {
        var frame:int = initial+int((getTimer()-epoch)*.03);
        var limit:int = roll == 1 ? marksOut[file] : seq.end();
        if (frame >= limit) {
            var prev:int = roll;
            pause();
            if (prev == 1) sourceFrame = limit-1;
            else cursor = limit-1;
            if (looping) preview(prev);
        } else if(roll == 1) sourceFrame = frame;
        else cursor = frame;
        if (roll == 2 && (xpos(cursor) > 1416 || cursor < view)) { ensureVisible(); draw(); }
    }
    hud.clear();
    srcClock.text = clock(sourceFrame);
    playheadClock.text = pgmClock.text = clock(cursor);
    sourcePlay.text = roll == 1 ? "Ⅱ" : "▶";
    transport2.text = roll == 2 ? "Ⅱ" : "▶";
    srcMonitor.visible = file >= 0 && seq.media[file].video;
    deck.show(srcMonitor,srcMonitor.visible ? [[0,file,sourceFrame/30,1,1]] : [],roll == 1);
    deck.show(pgmMonitor,seq.picture(cursor),roll == 2);
    if (file >= 0) {
        var sx:Number = 315+416*sourceFrame/seq.frames(file);
        box(hud,sx-2,386,4,16,0xffffff);
        if (!srcMonitor.visible)box(hud,335+376*sourceFrame/seq.frames(file),141,2,186,0xffffff);
    }
    box(hud,769,393,416*clamp(cursor/Math.max(1,seq.end()),0,1),4,0x72e2cf);
    box(hud,767+416*clamp(cursor/Math.max(1,seq.end()),0,1),386,4,16,0xffffff);
    for (var i:int=0;i<4;i++){
        var h:Number = Math.min(155,deck.level(i)*200);
        box(hud,1252+i*51,313-h,6,h,h>=149?0xff9950:0x72e2cf);
    }
    var cx:Number = xpos(cursor);
    if (cx>=152 && cx<=1416) {
        box(hud,cx,564,2,275,0xff7862);
        box(hud,cx-5,561,12,11,0xff7862,1,4);
    }
    if (dragChanged && candidate.length && candidate[1]>=0 && candidate[1]<=3) {
        var left:Number = Math.max(152,xpos(candidate[2]));
        var right:Number = Math.min(1416,xpos(candidate[2]+candidate[4]));
        box(hud,left,603+60*candidate[1],right-left,50,seq.accepts(candidate,index)?0xf3f6ff:0xff6759,.6,8);
    }
}
function save():void {
    pause();
    var state:* = seq.state();
    state.ins = marksIn;
    state.outs = marksOut;
    state.width = output;
    deck.save(state);
}
function exportFilm(kind:String):void {
    pause();
    if (!seq.end()) {say("Add a clip before exporting"); return;}
    deck.render(kind,output,30,seq.end()/30,seq.picture,seq.soundtrack());
}
function region(track:int,at:int):Array {
    return [file,track,at,marksIn[file],marksOut[file]-marksIn[file],0,12,false];
}
function append():void {
    if (file < 0) return;
    var t:int = seq.media[file].video ? 1 : 2;
    if (seq.place(region(t,seq.end(t)),-1)) {
        cursor = seq.clips[seq.selected][2];
        fitTimeline();
        say("Added to "+names[t]);
    } else say(seq.warning);
}
function setRange(which:int):void {
    if (file < 0) return;
    if (which != 1) marksIn[file] = which == 0 ? sourceFrame : 0;
    if (which != 0) marksOut[file] = which == 1 ? sourceFrame+1 : seq.frames(file);
    if (marksIn[file] >= marksOut[file]) {
        if (which == 0) marksOut[file] = seq.frames(file);
        else marksIn[file] = 0;
    }
}
function jump(dir:int):void {
    var frame:int = dir < 0 ? 0 : Math.max(0,seq.end()-1);
    for each(var m:int in seq.markers)
        if (dir*(m-cursor)>0 && dir*(m-frame)<0) frame = m;
    cursor = frame;
    ensureVisible();
}
function split():void {
    if (seq.selected < 0) {
        for (var i:int=0;i<4;i++) {
            seq.selected = seq.at(i,cursor);
            if (seq.selected >= 0) break;
        }
    }
    say(seq.split(cursor) ? "Split at "+clock(cursor) : "Select an unlocked clip and place the playhead inside it");
}
function tool(n:int):void {
    if (n < 2) {blade = n == 1; say(blade ? "Click a clip to split it" : "Move clips or drag either edge to trim");}
    if (n == 2) split();
    if (n == 3 || n == 4) {
        if (seq.selected < 0) say("Select a clip first");
        else if (seq.locked[seq.clips[seq.selected][1]]) say("Track locked");
        else {
            seq.remove(n == 4);
            say(n == 4 ? "Ripple delete on selected track" : "Clip deleted");
        }
    }
    if (n == 5 && seq.selected >= 0) {
        var copy:Array = seq.clips[seq.selected].slice();
        copy[2] = seq.end(copy[1]);
        if (!seq.place(copy,-1)) say(seq.warning);
        else { cursor = copy[2]; ensureVisible(); say("Duplicated on "+names[copy[1]]); }
    }
    if (n == 6) seq.mark(cursor);
    if (n == 7 || n == 8) jump(n == 7 ? -1 : 1);
    if (n == 9) { snap = !snap; say(snap ? "Snapping on" : "Snapping off"); }
    if (n == 10 || n == 11) {
        var back:Boolean = n == 10;
        var available:int = back ? seq.undoStack.length : seq.redoStack.length;
        seq.history(back);
        say(available ? (back ? "Undone" : "Redone") : (back ? "Nothing to undo" : "Nothing to redo"));
    }
    if (n == 12 || n == 14) {zoom = clamp(zoom*(n == 12 ? .5 : 2),.005,40); ensureVisible();}
    if (n == 13) fitTimeline();
}
function seek(x:Number):void {
    if (mode == "source" && file >= 0) sourceFrame = int(clamp((x-315)*seq.frames(file)/416,0,seq.frames(file)-1));
    if (mode == "program") cursor = int(clamp((x-769)*seq.end()/416,0,Math.max(0,seq.end()-1)));
    if (mode == "ruler") cursor = position(clamp(x,152,1416));
}
function mixer(x:Number,y:Number):void {
    if (mode == "gain") seq.volumes[mixTrack] = clamp(Math.round((310-y)/1.2)/100,0,1.25);
    if (mode == "pan") seq.pans[mixTrack] = clamp(Math.round((x-1244-51*mixTrack)/2)/10,-1,1);
}
function selectFX(which:int):void {
    if (seq.selected < 0) { say("Select a timeline clip first"); return; }
    var c:Array = seq.clips[seq.selected];
    if (seq.locked[c[1]]) { say("Track locked"); return; }
    if (which == 0 && c[1] >= 2) { say("Choose a video clip for picture transitions, or use Audio fade"); return; }
    seq.remember();
    if (which == 0) c[5] = (c[5]+1)%4;
    if (which == 1) c[6] = c[6] == 6 ? 12 : (c[6] == 12 ? 24 : 6);
    if (which == 2) c[7] = !c[7];
    say("Transition at the head of the selected clip. Audio fade affects both ends.");
}
function importButton(x:Number,y:Number):int {
    if (x>=876 && x<1004 && y>=10 && y<46) return 1;
    if (x>=184 && x<278 && y>=72 && y<100) return 2;
    return 0;
}
function browse(e:MouseEvent):void {
    // Finish the pointer gesture before WebKit hands focus to the file panel.
    var button:int = importButton(e.stageX,e.stageY);
    if (!busy && button && button==importButton(originX,originY)) deck.browse();
}
function press(e:MouseEvent):void {
    if (busy) return;
    var x:Number = e.stageX, y:Number = e.stageY;
    var i:int;
    originX = x; originY = y;
    mode = ""; candidate = []; index = -1; dragChanged = false;
    if (y >= 414 && y <= 452 && x >= 461 && x < 523) {preview(1);return;}
    if (y >= 414 && y <= 452 && x >= 887 && x < 940) {preview(2);return;}
    if (x >= 1220 && x < 1424 && y >= 151 && y < 442) {
        mixTrack = int((x-1220)/51);
        seq.remember();
        if (y < 329) mode = "gain";
        else if (y < 402) mode = "pan";
        else if ((x-1220)%51 < 23) seq.mute[mixTrack] = !seq.mute[mixTrack];
        else seq.solo[mixTrack] = !seq.solo[mixTrack];
        mixer(x,y);
        if (roll == 2) deck.listen(seq.soundtrack(),cursor/30);
        draw(); return;
    }
    pause();
    if (y < 56) {
        if (x>=1012 && x<1137) save();
        if (x>=1156 && x<1221) output = output == 1280 ? 1920 : (output == 1920 ? 960 : 1280);
        if (x>=1228 && x<1321) exportFilm("mp4");
        if (x>=1328 && x<1425) exportFilm("webm");
    } else if (x < 292 && y<488) {
        if (y>=117 && y<145) {filterMode = int(clamp((x-20)/87,0,2));page=0;}
        else if (y>=150 && y<445) {
            var row:int = page*5+int((y-150)/59);
            if (row<bin.length) {
                selectFile(bin[row]);
                mode = "bin";
                say("Drag to a track, or set In and Out in Source");
            }
        } else if (y>=447 && x>=205) page = Math.max(0,page+(x<241?-1:1));
    } else if (y>=380 && y<411 && x>=305 && x<1195) {
        mode = x<752 ? "source" : "program"; seek(x); ensureVisible();
    } else if (y>=415 && y<451 && x>=315 && x<1200) {
        if (x<385) setRange(0);
        else if (x<458) setRange(1);
        else if (x>=529 && x<602) setRange(2);
        else if (x>=606 && x<=731) append();
        else if (x>=769 && x<826) cursor=0;
        else if (x>=828 && x<886) cursor=Math.max(0,cursor-1);
        else if (x>=946 && x<1002) cursor++;
        else if (x>=1005 && x<1063) cursor=Math.max(0,seq.end()-1);
        else if (x>=1073) looping=!looping;
        ensureVisible();
    } else if (y>=508 && y<=541) {
        for(i=0;i<15;i++) if (x>=toolbar[i] && x<toolbar[i+1]-5) tool(i);
    } else if (x>=152 && x<=1416 && y>=552 && y<600) {
        mode="ruler";seek(x);
    } else if (y>=600 && y<840) {
        var lane:int=int((y-600)/60);
        if (x>=75 && x<=135) {
            seq.remember();seq.locked[lane]=!seq.locked[lane];
            say(names[lane]+(seq.locked[lane] ? " locked" : " unlocked"));
        } else if (x>=152 && x<=1416) {
            var pos:int=position(x);
            index=seq.at(lane,pos);
            seq.selected=index;
            if (index<0) {cursor=pos;mode="ruler";}
            else if (seq.locked[lane]) say("Track locked");
            else if (blade) {cursor=pos;split();}
            else {
                var c:Array=seq.clips[index];
                mode = distance(x-xpos(c[2]))<8 ? "left" : (distance(x-xpos(c[2]+c[4]))<8 ? "right" : "move");
                say(names[lane]+"    "+clock(c[2])+"    /    "+clock(c[4])+"    ·    Drag an edge to trim");
            }
        }
    } else if (y>=850 && y<=884) {
        if (x>=117 && x<480) selectFX(x<246 ? 0 : (x<363 ? 1 : 2));
        if (x>=1318) {
            var tips:Array=["Space  Play    ·    I / O  Set range    ·    A  Append    ·    M  Marker    ·    ← →  Step",
                "V  Select    ·    B  Blade    ·    S  Split    ·    D  Duplicate    ·    Shift + Delete  Ripple",
                "Z / Y  Undo / Redo    ·    + / −  Zoom    ·    F  Fit    ·    Scroll timeline to pan    ·    Esc  Cancel"];
            say(tips[tip]);tip=(tip+1)%3;
        }
    }
    draw();
}
function magnet(n:int, t:int):int {
    if (!snap) return n;
    var best:int = n;
    var gap:Number = 9/zoom;
    var points:Array = [0,cursor].concat(seq.markers);
    for(var i:int=0;i<seq.clips.length;i++){
        var b:Array=seq.clips[i];
        if (i!=index && b[1]==t) points.push(b[2],b[2]+b[4]);
    }
    for each(var p:int in points) if(distance(n-p)<gap){best=p;gap=distance(n-p);}
    return best;
}
function move(e:MouseEvent):void {
    if (busy || mode=="") return;
    var x:Number=e.stageX,y:Number=e.stageY;
    var lane:int=y<600 || y>=840 || x<152 || x>1416 ? -1 : int((y-600)/60);
    if (mode=="gain" || mode=="pan") {
        mixer(x,y);
        if (roll==2) deck.listen(seq.soundtrack(),cursor/30);
        draw();return;
    }
    if (mode=="source" || mode=="program" || mode=="ruler") {seek(x);return;}
    if (distance(x-originX)+distance(y-originY)<3 && !dragChanged) return;
    dragChanged=true;
    if (mode=="bin")candidate=region(lane,magnet(position(x),lane));
    else {
        var c:Array=seq.clips[index];
        candidate=c.slice();
        var delta:int=Math.round((x-originX)/zoom);
        if (mode=="move") {
            candidate[1]=lane;
            candidate[2]=magnet(Math.max(0,c[2]+delta),lane);
        } else if (mode=="left") {
            delta = clamp(magnet(c[2]+delta,c[1])-c[2],Math.max(-c[2],-c[3]),c[4]-1);
            candidate[2]+=delta;candidate[3]+=delta;candidate[4]-=delta;
        } else candidate[4]=clamp(magnet(c[2]+c[4]+delta,c[1])-c[2],1,seq.frames(c[0])-c[3]);
    }
}
function release(e:MouseEvent):void {
    if (!busy && dragChanged && candidate.length && e.type==MouseEvent.MOUSE_UP) {
        if (seq.place(candidate,index)) {
            cursor=candidate[2];ensureVisible();
            say(names[candidate[1]]+"   ·   "+clock(candidate[2])+"   /   "+clock(candidate[4]));
        } else say(seq.warning);
    }
    mode="";dragChanged=false;candidate=[];
    draw();
}
function scroll(e:MouseEvent):void {
    if (busy) return;
    if (e.stageY>=550) view=int(clamp(view-e.delta*100/zoom,0,Math.max(0,seq.end()-1)));
    else if(e.stageX<292) page=Math.max(0,page-e.delta);
    draw();e.preventDefault();
}
function key(e:KeyboardEvent):void {
    var k:int=e.keyCode;
    if (busy) { if(k==27) { deck.cancel(); e.preventDefault(); } return; }
    if (k==32) preview(2);
    else {
        pause();
        if (k==73) setRange(0);
        else if (k==79) setRange(1);
        else if (k==65) append();
        else if (k==83 && e.ctrlKey) save();
        else if (k==83) split();
        else if (k==86) tool(0);
        else if (k==66) tool(1);
        else if (k==68) tool(5);
        else if (k==77) tool(6);
        else if (k==90) tool(e.shiftKey?11:10);
        else if (k==89) tool(11);
        else if (k==8 || k==46) tool(e.shiftKey?4:3);
        else if (k==189) tool(12);
        else if (k==70) tool(13);
        else if (k==187) tool(14);
        else if (k==36) cursor=0;
        else if (k==35)cursor=Math.max(0,seq.end()-1);
        else if (k==37 || k==39) {
            var step:int=k==37?-1:1;
            if(e.shiftKey && file>=0)sourceFrame=clamp(sourceFrame+step,0,seq.frames(file)-1);
            else cursor=Math.max(0,cursor+step);
        } else return;
        ensureVisible();
    }
    draw();e.preventDefault();
}
addEventListener(MouseEvent.MOUSE_DOWN,press);
addEventListener(MouseEvent.CLICK,browse);
addEventListener(MouseEvent.MOUSE_MOVE,move);
addEventListener(MouseEvent.MOUSE_UP,release);
addEventListener(MouseEvent.RELEASE_OUTSIDE,release);
addEventListener(MouseEvent.MOUSE_WHEEL,scroll);
addEventListener(KeyboardEvent.KEY_DOWN,key);
addEventListener(Event.ENTER_FRAME,tick);
draw();
