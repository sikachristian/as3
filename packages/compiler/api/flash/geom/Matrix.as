package flash.geom {
    public class Matrix {
        public var a:Number;
        public var b:Number;
        public var c:Number;
        public var d:Number;
        public var tx:Number;
        public var ty:Number;
        public function Matrix(a:Number=1,b:Number=0,c:Number=0,d:Number=1,tx:Number=0,ty:Number=0) {}
        public function setTo(a:Number,b:Number,c:Number,d:Number,tx:Number,ty:Number):void {throw "native";}
        public function clone():Matrix {throw "native";}
        public function identity():void {throw "native";}
        public function transformPoint(point:Point):Point {throw "native";}
        public function deltaTransformPoint(point:Point):Point {throw "native";}
        public function concat(m:Matrix):void {throw "native";}
        public function translate(x:Number,y:Number):void {throw "native";}
        public function scale(sx:Number,sy:Number):void {throw "native";}
        public function rotate(angle:Number):void {throw "native";}
        public function invert():void {throw "native";}
        public function createBox(sx:Number,sy:Number,rotation:Number=0,tx:Number=0,ty:Number=0):void {throw "native";}
        public function createGradientBox(width:Number,height:Number,rotation:Number=0,tx:Number=0,ty:Number=0):void {throw "native";}
    }
}
