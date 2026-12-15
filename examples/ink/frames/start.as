import flash.events.MouseEvent;
import flash.display.Sprite;
import flash.display.Shape;

stop();
var paper:Sprite=new Sprite();
addChild(paper);
var tone:uint=0x284ad8;
var drawing:Boolean=false;
var stroke:Shape;
addEventListener(MouseEvent.MOUSE_DOWN, startStroke);
addEventListener(MouseEvent.MOUSE_MOVE, drawStroke);
addEventListener(MouseEvent.MOUSE_UP, finishStroke);
blue.addEventListener(MouseEvent.CLICK, useBlue);
coral.addEventListener(MouseEvent.CLICK, useCoral);
undoStroke.addEventListener(MouseEvent.CLICK, undo);
clearPage.addEventListener(MouseEvent.CLICK, clearDrawing);

function startStroke(e:MouseEvent):void {
    if(e.stageY<80)return;
    drawing=true;
    stroke=new Shape();
    paper.addChild(stroke);
    stroke.graphics.lineStyle(7,tone);
    stroke.graphics.moveTo(e.stageX,e.stageY);
    stroke.graphics.lineTo(e.stageX+0.1,e.stageY);
}
function drawStroke(e:MouseEvent):void {
    if(!e.buttonDown || e.stageY<80)drawing=false;
    if(drawing)stroke.graphics.lineTo(e.stageX,e.stageY);
}
function finishStroke(e:MouseEvent):void {
    drawing=false;
    trace("Strokes",paper.numChildren);
}
function useBlue(e:MouseEvent):void { tone=0x284ad8; }
function useCoral(e:MouseEvent):void { tone=0xea5245; }
function undo(e:MouseEvent):void {
    if(paper.numChildren>0)paper.removeChildAt(paper.numChildren-1);
}
function clearDrawing(e:MouseEvent):void {
    while(paper.numChildren>0)paper.removeChildAt(0);
}
