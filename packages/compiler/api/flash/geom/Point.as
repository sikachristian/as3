package flash.geom {
    public class Point {
        public var x:Number;
        public var y:Number;
        public function Point(x:Number=0,y:Number=0) {}
        public function get length():Number {throw "native";}
        public function clone():Point {throw "native";}
        public function add(p:Point):Point {throw "native";}
        public function subtract(p:Point):Point {throw "native";}
    }
}
