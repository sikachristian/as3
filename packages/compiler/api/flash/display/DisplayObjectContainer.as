package flash.display {
    import flash.geom.Point;
    public class DisplayObjectContainer extends InteractiveObject {
        public var tabChildren:Boolean;
        public var mouseChildren:Boolean;
        public function getObjectsUnderPoint(point:Point):Array { throw "native"; }
        public function areInaccessibleObjectsUnderPoint(point:Point):Boolean { throw "native"; }
        public function get numChildren():int { throw "native"; }
        public function addChild(child:DisplayObject):DisplayObject { throw "native"; }
        public function addChildAt(child:DisplayObject, index:int):DisplayObject { throw "native"; }
        public function getChildAt(index:int):DisplayObject { throw "native"; }
        public function getChildByName(name:String):DisplayObject { throw "native"; }
        public function getChildIndex(child:DisplayObject):int { throw "native"; }
        public function contains(child:DisplayObject):Boolean { throw "native"; }
        public function removeChildren(beginIndex:int=0,endIndex:int=2147483647):void { throw "native"; }
        public function removeChild(child:DisplayObject):DisplayObject { throw "native"; }
        public function removeChildAt(index:int):DisplayObject { throw "native"; }
        public function setChildIndex(child:DisplayObject,index:int):void { throw "native"; }
        public function swapChildren(a:DisplayObject,b:DisplayObject):void { throw "native"; }
        public function swapChildrenAt(i:int,j:int):void { throw "native"; }
    }
}
