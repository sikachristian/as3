import flash.events.MouseEvent;

stop();
departButton.addEventListener(MouseEvent.CLICK, depart);

function depart(event:MouseEvent):void {
    departButton.removeEventListener(MouseEvent.CLICK, depart);
    gotoAndPlay("departure");
}
