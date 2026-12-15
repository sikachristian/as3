package flash.display {
    public class MovieClip {
        public var x:Number;
        public var y:Number;
        public function get currentFrame():int { throw "native"; }
        public function get totalFrames():int { throw "native"; }
        public function stop():void { throw "native"; }
        public function play():void { throw "native"; }
        public function gotoAndPlay(frame:Object):void { throw "native"; }
        public function gotoAndStop(frame:Object):void { throw "native"; }
        public function addEventListener(type:String, listener:Function):void { throw "native"; }
        public function removeEventListener(type:String, listener:Function):void { throw "native"; }
    }
}
