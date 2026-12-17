import flash.events.MouseEvent;
import flash.display.Shape;
import flash.display.Graphics;
import flash.geom.Point;

stop();
var sheet:Shape = new Shape();
var overlay:Shape = new Shape();
addChild(sheet);
addChild(overlay);
var palette:Array = [0x5afafa,0x5289ff,0xa681ff,0xff70bf,0xff695e,0xffbf32,0xd9ff67,0xf5f5fa];
var sizes:Array = [2,6,12,24];
var hints:Array = [hint0View,hint1View,hint2View,hint3View,hint4View,hint5View,hint6View,hint7View];
var tool:int = 0;
var colorIndex:int = 0;
var weight:int = 1;
var paperColor:uint = 0x090b12;
var leftEdge:int = 34;
var topEdge:int = 90;
var cols:int = 626;
var rows:int = 450;
// Each operation is [tool, color, width, coordinates]. History shares
// immutable operations. Only the line being reshaped needs a new copy.
var marks:Array = [];
var history:Array = [marks];
var revision:int = 0;
var active:int = -1;
var handle:int = -1;
var dragging:Boolean = false;
var center:Point;
var pixels:Array = [];
var g:Graphics = sheet.graphics;
var hud:Graphics = overlay.graphics;

function commit():void {
    revision++;
    history.length = revision;
    history[revision] = marks;
    if (revision>100) { history.shift(); revision--; }
}
function chooseTool(n:int):void {
    hints[tool].alpha = 0;
    tool = n;
    hints[n].alpha = 1;
    activeToolView.x = 724 + (n%2)*128;
    activeToolView.y = 169 + int(n/2)*51;
    active = -1;
    if (n==3) {
        for (var i:int=marks.length-1;i>=0;i--) {
            if (marks[i][0]==2) { active=i; break; }
        }
    }
    guides();
}
function chooseColor(n:int):void {
    colorIndex = n;
    selectedColorView.x = 737 + (n%4)*64;
    selectedColorView.y = 498 + int(n/4)*51;
    if (tool==1 || tool==7) chooseTool(0);
}
function controls(x:Number,y:Number):void {
    if (x>=690 && x<978 && y>=20 && y<58 && (x-690)%99<90) {
        var command:int=int((x-690)/99);
        if (command==0 && revision>0) revision--;
        if (command==1 && revision+1<history.length) revision++;
        if (command==2 && marks.length>0) { marks=[]; commit(); }
        marks=history[revision];
        chooseTool(tool);
        redraw();
    }
    var dx:Number=x-708;
    if (dx<0 || dx>=250) return;
    if (y>=128 && y<325 && (y-128)%51<44 && dx%128<122)
        chooseTool(int((y-128)/51)*2+int(dx/128));
    if (y>=375 && y<421 && dx%64<58) {
        weight=int(dx/64);
        activeWeightView.x=718+64*weight;
    }
    if (y>=477 && y<571 && (y-477)%51<43 && dx%64<58)
        chooseColor(int((y-477)/51)*4+int(dx/64));
}

function guides():void {
    hud.clear();
    if (tool!=3 || active<0) return;
    var p:Array=marks[active][3];
    hud.lineStyle(1,0xd9ff67);
    hud.moveTo(p[0],p[1]); hud.lineTo(p[2],p[3]);
    hud.moveTo(p[4],p[5]); hud.lineTo(p[6],p[7]);
    for (var i:int=0;i<8;i+=2) {
        hud.lineStyle(2,0x101116);
        hud.beginFill(i==0 || i==6 ? 0xffffff : 0xd9ff67);
        hud.drawCircle(p[i],p[i+1],6);
        hud.endFill();
    }
}
function cubic(a:Number,b:Number,c:Number,d:Number,t:Number):Number {
    var u:Number=1-t;
    return a*u*u*u+3*b*t*u*u+3*c*u*t*t+d*t*t*t;
}
function distance2(x:Number,y:Number,a:Number,b:Number):Number {
    return (a-x)*(a-x)+(b-y)*(b-y);
}
function findLine(x:Number,y:Number):int {
    for (var i:int=marks.length-1;i>=0;i--) {
        if (marks[i][0]!=2) continue;
        var p:Array=marks[i][3];
        for (var j:int=0;j<=120;j++) {
            var t:Number=j/120;
            if (distance2(x,y,cubic(p[0],p[2],p[4],p[6],t),
                cubic(p[1],p[3],p[5],p[7],t))<169) return i;
        }
    }
    return -1;
}
function redraw():void {
    g.clear();
    for (var i:int=0;i<marks.length;i++) {
        var m:Array=marks[i];
        var p:Array=m[3];
        if (m[0]==6) {
            g.lineStyle(0,0,0);
            g.beginFill(m[1]);
            for (var j:int=0;j<p.length;j+=3) g.drawRect(p[j],p[j+1],p[j+2],1);
            g.endFill();
        } else {
            g.lineStyle(m[2],m[1]);
            g.moveTo(p[0],p[1]);
            if (m[0]==2) g.cubicCurveTo(p[2],p[3],p[4],p[5],p[6],p[7]);
            else {
                for (var k:int=2;k<p.length;k+=2) g.lineTo(p[k],p[k+1]);
            }
        }
    }
    guides();
}

// Build a one-pixel lookup only on bucket and picker clicks. The same
// paths drive the vector artwork and the boundaries used by the fill.
function stamp(x:Number,y:Number,r:Number,c:uint):void {
    var cx:int=int(x)-leftEdge;
    var cy:int=int(y)-topEdge;
    var radius:int=int(r);
    for (var v:int=-radius;v<=radius;v++) {
        var offset:int=(cy+v)*cols+cx;
        for (var u:int=-radius;u<=radius;u++) {
            if (u*u+v*v<=r*r && cx+u>=0 && cx+u<cols && cy+v>=0 && cy+v<rows)
                pixels[offset+u]=c;
        }
    }
}
function raster():void {
    pixels=[];
    for (var pos:int=0;pos<rows*cols;pos++) pixels[pos]=paperColor;
    for (var i:int=0;i<marks.length;i++) {
        var m:Array=marks[i];
        var p:Array=m[3];
        if (m[0]==6) {
            for (var k:int=0;k<p.length;k+=3) {
                var start:int=(p[k+1]-topEdge)*cols+p[k]-leftEdge;
                for (var n:int=0;n<p[k+2];n++) pixels[start+n]=m[1];
            }
            continue;
        }
        var x:Number=p[0];
        var y:Number=p[1];
        var steps:int=m[0]==2 ? 180 : int(p.length/2)-1;
        for (var j:int=1;j<=steps;j++) {
            var t:Number=j/steps;
            var a:Number=m[0]==2 ? cubic(p[0],p[2],p[4],p[6],t) : p[2*j];
            var b:Number=m[0]==2 ? cubic(p[1],p[3],p[5],p[7],t) : p[2*j+1];
            var count:int=int(Math.max(a-x,x-a,b-y,y-b))+1;
            for (var h:int=0;h<=count;h++)
                stamp(x+(a-x)*h/count,y+(b-y)*h/count,m[2]/2,m[1]);
            x=a; y=b;
        }
    }
}
function fillAt(x:int,y:int):void {
    raster();
    var seed:int=(y-topEdge)*cols+x-leftEdge;
    var old:uint=pixels[seed];
    if (tool==7) {
        for (var i:int=0;i<palette.length;i++) {
            if (palette[i]==old) { chooseColor(i); break; }
        }
        pixels=[];
        return;
    }
    var color:uint=palette[colorIndex];
    if (old==color) { pixels=[]; return; }
    // Iterative scanlines avoid recursion even on a completely blank page.
    var runs:Array=[];
    var stack:Array=[seed];
    while (stack.length>0) {
        var index:int=stack.pop();
        if (pixels[index]!=old) continue;
        var row:int=int(index/cols);
        while (index>row*cols && pixels[index-1]==old) index--;
        var first:int=index;
        while (index<(row+1)*cols && pixels[index]==old) {
            pixels[index]=color;
            if (row>0 && pixels[index-cols]==old &&
                (index==first || pixels[index-cols-1]!=old)) stack.push(index-cols);
            if (row+1<rows && pixels[index+cols]==old &&
                (index==first || pixels[index+cols-1]!=old)) stack.push(index+cols);
            index++;
        }
        runs.push(first%cols+leftEdge,row+topEdge,index-first);
    }
    pixels=[];
    marks=marks.concat([[6,color,0,runs]]);
    commit();
    redraw();
}

function begin(e:MouseEvent):void {
    var x:Number=e.stageX;
    var y:Number=e.stageY;
    dragging=false;
    if (x<leftEdge || x>=leftEdge+cols || y<topEdge || y>=topEdge+rows) {
        controls(x,y);
        return;
    }
    if (tool>=6) { fillAt(int(x),int(y)); return; }
    handle=-1;
    if (tool==3) {
        if (active>=0) {
            var line:Array=marks[active][3];
            for (var i:int=0;i<8;i+=2) {
                if (distance2(x,y,line[i],line[i+1])<=121) {
                    handle=i;
                    marks=marks.slice();
                    marks[active]=marks[active].slice();
                    marks[active][3]=line.slice();
                    dragging=true;
                    return;
                }
            }
        }
        var found:int=findLine(x,y);
        if (found>=0) { active=found; guides(); return; }
    }
    var w:int=sizes[weight];
    x=Math.max(leftEdge+w/2,Math.min(leftEdge+cols-w/2,x));
    y=Math.max(topEdge+w/2,Math.min(topEdge+rows-w/2,y));
    var kind:int=tool==3 ? 2 : tool;
    var ink:uint=tool==1 ? paperColor : palette[colorIndex];
    center=new Point(x,y);
    active=marks.length;
    marks=marks.concat([[kind,ink,w,[x,y]]]);
    dragging=true;
    update(x,y);
}
function update(x:Number,y:Number):void {
    var m:Array=marks[active];
    var r:Number=m[2]/2;
    x=Math.max(leftEdge+r,Math.min(leftEdge+cols-r,x));
    y=Math.max(topEdge+r,Math.min(topEdge+rows-r,y));
    var p:Array=m[3];
    var a:Number=p[0];
    var b:Number=p[1];
    if (tool<=1) {
        // Extend the current path without replaying earlier strokes on each move.
        if (p.length==2) {
            g.lineStyle(m[2],m[1]);
            g.moveTo(a,b);
            x=a+0.01;
        }
        p.push(x,y);
        g.lineTo(x,y);
        return;
    } else if (handle>=0) {
        p[handle]=x;
        p[handle+1]=y;
    } else if (m[0]==2) {
        m[3]=[a,b,(2*a+x)/3,(2*b+y)/3,(a+2*x)/3,(b+2*y)/3,x,y];
    } else if (tool==4) {
        m[3]=[a,b,x,b,x,y,a,y,a,b];
    } else {
        a=center.x; b=center.y;
        var radius:Number=Math.min(Point.distance(center,new Point(x,y)),a-leftEdge-r,
            leftEdge+cols-r-a,b-topEdge-r,topEdge+rows-r-b);
        // Keep the center separately while dragging. The final closed path
        // is sampled identically for stroke display and bucket boundaries.
        var ring:Array=[];
        for (var step:int=0;step<128;step++) {
            var offset:Point=Point.polar(radius,step*6.28318530718/128);
            ring.push(a+offset.x,b+offset.y);
        }
        ring.push(a+radius,b);
        m[3]=ring;
    }
    redraw();
}
function move(e:MouseEvent):void {
    if (!dragging) return;
    if (!e.buttonDown) { finish(e); return; }
    update(e.stageX,e.stageY);
}
function finish(e:MouseEvent):void {
    if (!dragging) return;
    dragging=false;
    commit();
    trace("Ink",revision);
}
addEventListener(MouseEvent.MOUSE_DOWN,begin);
addEventListener(MouseEvent.MOUSE_MOVE,move);
addEventListener(MouseEvent.MOUSE_UP,finish);
