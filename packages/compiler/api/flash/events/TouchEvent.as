package flash.events {
    public class TouchEvent extends Event {
        public static const TOUCH_BEGIN:String="touchBegin";
        public static const TOUCH_MOVE:String="touchMove";
        public static const TOUCH_END:String="touchEnd";
        public var touchPointID:int;
        public var isPrimaryTouchPoint:Boolean;
        public var localX:Number;
        public var localY:Number;
        public var sizeX:Number;
        public var sizeY:Number;
        public var pressure:Number;
        public var stageX:Number;
        public var stageY:Number;
        public function TouchEvent(type:String,bubbles:Boolean=true,cancelable:Boolean=false,touchPointID:int=0,isPrimaryTouchPoint:Boolean=false,localX:Number=0,localY:Number=0,sizeX:Number=0,sizeY:Number=0,pressure:Number=0) {super(type,bubbles,cancelable);}
    }
}
