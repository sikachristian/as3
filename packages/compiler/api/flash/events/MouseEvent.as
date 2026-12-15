package flash.events {
    import flash.display.DisplayObject;
    public class MouseEvent extends Event {
        public var relatedObject:DisplayObject;
        public var ctrlKey:Boolean;
        public var shiftKey:Boolean;
        public var altKey:Boolean;
        public var delta:int;
        public static const ROLL_OVER:String="rollOver";
        public static const ROLL_OUT:String="rollOut";
        public static const MOUSE_OVER:String="mouseOver";
        public static const MOUSE_OUT:String="mouseOut";
        public static const MOUSE_WHEEL:String="mouseWheel";
        public static const DOUBLE_CLICK:String="doubleClick";
        public function MouseEvent(type:String, bubbles:Boolean=true, cancelable:Boolean=false) {super(type,bubbles,cancelable);}
        public var stageX:Number;
        public var stageY:Number;
        public var localX:Number;
        public var localY:Number;
        public var buttonDown:Boolean;
        public static const MOUSE_DOWN:String = "mouseDown";
        public static const MOUSE_UP:String = "mouseUp";
        public static const RELEASE_OUTSIDE:String = "releaseOutside";
        public static const MOUSE_MOVE:String = "mouseMove";
        public static const CLICK:String = "click";
    }
}
