import flash.events.MouseEvent;

stop();
continueButton.addEventListener(MouseEvent.CLICK, submit);

function submit(event:MouseEvent):void {
    continueButton.removeEventListener(MouseEvent.CLICK, submit);
    greeting.text = "Welcome, " + firstName.text;
    gotoAndStop("complete");
}
