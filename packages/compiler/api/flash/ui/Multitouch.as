package flash.ui {
    public final class Multitouch {
        public static var inputMode:String;
        public static function get supportsTouchEvents():Boolean {throw "native";}
        public static function get maxTouchPoints():int {throw "native";}
    }
}
