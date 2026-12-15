package flash.events {
    public class MouseEvent extends Event {
        public function MouseEvent(type:String, bubbles:Boolean=true, cancelable:Boolean=false) {super(type,bubbles,cancelable);}
        public var stageX:Number;
        public var stageY:Number;
        public var localX:Number;
        public var localY:Number;
        public var buttonDown:Boolean;
        public static const MOUSE_DOWN:String = "mouseDown";
        public static const MOUSE_UP:String = "mouseUp";
        public static const MOUSE_MOVE:String = "mouseMove";
        public static const CLICK:String = "click";
    }
}
