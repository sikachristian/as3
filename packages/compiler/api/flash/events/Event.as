package flash.events {
    public class Event {
        public static const OPEN:String="open";
        public static const SOUND_COMPLETE:String="soundComplete";
        public static const COMPLETE:String="complete";
        public static const CHANGE:String="change";
        public static const ADDED:String="added";
        public static const REMOVED:String="removed";
        public static const ADDED_TO_STAGE:String="addedToStage";
        public static const REMOVED_FROM_STAGE:String="removedFromStage";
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
