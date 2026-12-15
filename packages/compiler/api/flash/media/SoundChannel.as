package flash.media {
    import flash.events.EventDispatcher;
    public final class SoundChannel extends EventDispatcher {
        public function get position():Number {throw "native";}
        public function get soundTransform():SoundTransform {throw "native";}
        public function set soundTransform(value:SoundTransform):void {throw "native";}
        public function stop():void {throw "native";}
    }
}
