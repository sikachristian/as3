package flash.sensors {
    import flash.events.EventDispatcher;
    public class Accelerometer extends EventDispatcher {
        public static function get isSupported():Boolean {throw "native";}
        public function get muted():Boolean {throw "native";}
    }
}
