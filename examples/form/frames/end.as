import flash.events.MouseEvent;

stop();
backButton.addEventListener(MouseEvent.CLICK, edit);

function edit(event:MouseEvent):void {
    backButton.removeEventListener(MouseEvent.CLICK, edit);
    gotoAndStop("start");
}
