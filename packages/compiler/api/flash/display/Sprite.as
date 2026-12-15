package flash.display {
    import flash.geom.Rectangle;
    public class Sprite extends DisplayObjectContainer {
        public var buttonMode:Boolean;
        public var useHandCursor:Boolean;
        public var hitArea:Sprite;
        public function get dropTarget():DisplayObject {throw "native";}
        public function startDrag(lockCenter:Boolean=false,bounds:Rectangle=null):void {throw "native";}
        public function stopDrag():void {throw "native";}
        public function get graphics():Graphics {throw "native";}
    }
}
