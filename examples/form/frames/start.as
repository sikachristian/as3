import flash.events.MouseEvent;

stop();
addEventListener(MouseEvent.CLICK, submit);

function submit(event:MouseEvent):void {
    if (event.target != continueButton) return;
    removeEventListener(MouseEvent.CLICK, submit);
    greeting.text = "Welcome, " + firstName.text;
    gotoAndStop("complete");
}
