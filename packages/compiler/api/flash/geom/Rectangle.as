package flash.geom {
    public class Rectangle {
        public var x:Number;
        public var y:Number;
        public var width:Number;
        public var height:Number;
        public var left:Number;
        public var top:Number;
        public var right:Number;
        public var bottom:Number;
        public function Rectangle(x:Number=0,y:Number=0,width:Number=0,height:Number=0) {}
        public var topLeft:Point;
        public var bottomRight:Point;
        public var size:Point;
        public function copyFrom(r:Rectangle):void {throw "native";}
        public function inflatePoint(p:Point):void {throw "native";}
        public function offsetPoint(p:Point):void {throw "native";}
        public function clone():Rectangle {throw "native";}
        public function equals(other:Rectangle):Boolean {throw "native";}
        public function setTo(x:Number,y:Number,w:Number,h:Number):void {throw "native";}
        public function setEmpty():void {throw "native";}
        public function isEmpty():Boolean {throw "native";}
        public function contains(x:Number,y:Number):Boolean {throw "native";}
        public function containsPoint(p:Point):Boolean {throw "native";}
        public function containsRect(r:Rectangle):Boolean {throw "native";}
        public function intersects(r:Rectangle):Boolean {throw "native";}
        public function intersection(r:Rectangle):Rectangle {throw "native";}
        public function union(r:Rectangle):Rectangle {throw "native";}
        public function offset(dx:Number,dy:Number):void {throw "native";}
        public function inflate(dx:Number,dy:Number):void {throw "native";}
    }
}
