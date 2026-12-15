import flash.events.MouseEvent;
import flash.events.KeyboardEvent;

stop();
addEventListener(MouseEvent.CLICK, submit);
addEventListener(KeyboardEvent.KEY_DOWN, key);

function key(event:KeyboardEvent):void {
    if (event.keyCode == 13 && event.target == firstName) {
        event.preventDefault();
        complete();
    }
}
function submit(event:MouseEvent):void {
    if (event.target == continueButton) complete();
}
function complete():void {
    removeEventListener(MouseEvent.CLICK, submit);
    removeEventListener(KeyboardEvent.KEY_DOWN, key);
    greeting.text = "Welcome, " + firstName.text;
    gotoAndStop("complete");
}
