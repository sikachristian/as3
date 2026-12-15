import flash.events.MouseEvent;

stop();
replayButton.addEventListener(MouseEvent.CLICK, replay);

function replay(event:MouseEvent):void {
    replayButton.removeEventListener(MouseEvent.CLICK, replay);
    gotoAndStop(1);
}
