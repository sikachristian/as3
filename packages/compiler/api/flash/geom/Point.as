package flash.geom {
    public class Point {
        public var x:Number;
        public var y:Number;
        public function Point(x:Number=0,y:Number=0) {}
        public function get length():Number {throw "native";}
        public static function distance(a:Point,b:Point):Number {throw "native";}
        public static function interpolate(a:Point,b:Point,f:Number):Point {throw "native";}
        public static function polar(length:Number,angle:Number):Point {throw "native";}
        public function copyFrom(p:Point):void {throw "native";}
        public function offset(dx:Number,dy:Number):void {throw "native";}
        public function setTo(x:Number,y:Number):void {throw "native";}
        public function normalize(thickness:Number):void {throw "native";}
        public function equals(p:Point):Boolean {throw "native";}
        public function clone():Point {throw "native";}
        public function add(p:Point):Point {throw "native";}
        public function subtract(p:Point):Point {throw "native";}
    }
}
