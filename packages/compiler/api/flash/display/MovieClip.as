package flash.display {
    public class MovieClip extends Sprite {
        public var enabled:Boolean;
        public var useHandCursor:Boolean;
        public function get framesLoaded():int { throw "native"; }
        public function get currentLabel():String { throw "native"; }
        public function get currentFrameLabel():String { throw "native"; }
        public function get currentLabels():Array { throw "native"; }
        public function get isPlaying():Boolean { throw "native"; }
        public function get scenes():Array {throw "native";}
        public function get currentScene():Scene {throw "native";}
        public function nextScene():void {throw "native";}
        public function prevScene():void {throw "native";}
        public function nextFrame():void { throw "native"; }
        public function prevFrame():void { throw "native"; }
        public function get currentFrame():int { throw "native"; }
        public function get totalFrames():int { throw "native"; }
        public function stop():void { throw "native"; }
        public function play():void { throw "native"; }
        public function gotoAndPlay(frame:Object,scene:String=null):void { throw "native"; }
        public function gotoAndStop(frame:Object,scene:String=null):void { throw "native"; }
    }
}
