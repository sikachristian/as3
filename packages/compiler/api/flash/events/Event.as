package flash.events {
    public class Event {
        public static const ENTER_FRAME:String = "enterFrame";
        public static const EXIT_FRAME:String = "exitFrame";
        public var type:String;
        public var target:Object;
        public var currentTarget:Object;
        public var eventPhase:int;
        public var bubbles:Boolean;
        public var cancelable:Boolean;
        public function Event(type:String, bubbles:Boolean=false, cancelable:Boolean=false) {}
        public function stopPropagation():void {throw "native";}
        public function stopImmediatePropagation():void {throw "native";}
        public function preventDefault():void {throw "native";}
        public function isDefaultPrevented():Boolean {throw "native";}
        public function clone():Event {throw "native";}
    }
}
