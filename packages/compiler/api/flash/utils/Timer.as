package flash.utils {
    import flash.events.EventDispatcher;
    public class Timer extends EventDispatcher {
        public function Timer(delay:Number,repeatCount:int=0){}
        public var delay:Number;
        public var repeatCount:int;
        public function get currentCount():int {throw "native";}
        public function get running():Boolean {throw "native";}
        public function start():void {throw "native";}
        public function stop():void {throw "native";}
        public function reset():void {throw "native";}
    }
}
