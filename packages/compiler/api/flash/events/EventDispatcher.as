package flash.events {
    public class EventDispatcher {
        public function dispatchEvent(event:Event):Boolean { throw "native"; }
        public function hasEventListener(type:String):Boolean { throw "native"; }
        public function willTrigger(type:String):Boolean { throw "native"; }
        public function addEventListener(type:String, listener:Function, useCapture:Boolean=false, priority:int=0):void { throw "native"; }
        public function removeEventListener(type:String, listener:Function, useCapture:Boolean=false):void { throw "native"; }
    }
}
