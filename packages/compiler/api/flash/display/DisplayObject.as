package flash.display {
    import flash.events.EventDispatcher;
    import flash.accessibility.AccessibilityProperties;
    import flash.geom.Point;
    public class DisplayObject extends EventDispatcher {
        public function globalToLocal(p:Point):Point {throw "native";}
        public function localToGlobal(p:Point):Point {throw "native";}
        public function hitTestPoint(x:Number,y:Number,shapeFlag:Boolean=false):Boolean {throw "native";}
        public var accessibilityProperties:AccessibilityProperties;
        public var mask:DisplayObject;
        public var blendMode:String;
        public function get mouseX():Number {throw "native";}
        public function get mouseY():Number {throw "native";}
        public var x:Number;
        public var y:Number;
        public var name:String;
        public var scaleX:Number;
        public var scaleY:Number;
        public var rotation:Number;
        public var alpha:Number;
        public var visible:Boolean;
        public var doubleClickEnabled:Boolean;
        public function get parent():DisplayObjectContainer { throw "native"; }
        public function get root():DisplayObject { throw "native"; }
        public function get stage():Stage {throw "native";}
    }
}
