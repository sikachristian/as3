package flash.media {
    import flash.events.EventDispatcher;
    import flash.net.URLRequest;
    public class Sound extends EventDispatcher {
        public function Sound(stream:URLRequest=null) {}
        public function load(stream:URLRequest):void {throw "native";}
        public function play(startTime:Number=0, loops:int=0, sndTransform:SoundTransform=null):SoundChannel {throw "native";}
        public function get length():Number {throw "native";}
        public function get bytesLoaded():uint {throw "native";}
        public function get bytesTotal():int {throw "native";}
        public function get url():String {throw "native";}
    }
}
