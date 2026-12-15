package flash.display {
    import flash.events.Event;
    import flash.geom.Point;
    public class MovieClip {
        public function globalToLocal(p:Point):Point {throw "native";}
        public function localToGlobal(p:Point):Point {throw "native";}
        public function hitTestPoint(x:Number,y:Number,shapeFlag:Boolean=false):Boolean {throw "native";}
        public function get graphics():Graphics {throw "native";}
        public var mask:MovieClip;
        public var x:Number;
        public var y:Number;
        public var name:String;
        public var scaleX:Number;
        public var scaleY:Number;
        public var rotation:Number;
        public var alpha:Number;
        public var enabled:Boolean;
        public var useHandCursor:Boolean;
        public var visible:Boolean;
        public function get parent():MovieClip { throw "native"; }
        public function get root():MovieClip { throw "native"; }
        public function get numChildren():int { throw "native"; }
        public function get framesLoaded():int { throw "native"; }
        public function get currentLabel():String { throw "native"; }
        public function get currentFrameLabel():String { throw "native"; }
        public function get currentLabels():Array { throw "native"; }
        public function get isPlaying():Boolean { throw "native"; }
        public function nextFrame():void { throw "native"; }
        public function prevFrame():void { throw "native"; }
        public function addChild(child:MovieClip):MovieClip { throw "native"; }
        public function addChildAt(child:MovieClip, index:int):MovieClip { throw "native"; }
        public function getChildAt(index:int):MovieClip { throw "native"; }
        public function getChildByName(name:String):MovieClip { throw "native"; }
        public function getChildIndex(child:MovieClip):int { throw "native"; }
        public function contains(child:MovieClip):Boolean { throw "native"; }
        public function removeChild(child:MovieClip):MovieClip { throw "native"; }
        public function removeChildAt(index:int):MovieClip { throw "native"; }
        public function setChildIndex(child:MovieClip,index:int):void { throw "native"; }
        public function swapChildren(a:MovieClip,b:MovieClip):void { throw "native"; }
        public function swapChildrenAt(i:int,j:int):void { throw "native"; }
        public function get currentFrame():int { throw "native"; }
        public function get totalFrames():int { throw "native"; }
        public function stop():void { throw "native"; }
        public function play():void { throw "native"; }
        public function gotoAndPlay(frame:Object):void { throw "native"; }
        public function gotoAndStop(frame:Object):void { throw "native"; }
        public function dispatchEvent(event:Event):Boolean { throw "native"; }
        public function hasEventListener(type:String):Boolean { throw "native"; }
        public function willTrigger(type:String):Boolean { throw "native"; }
        public function addEventListener(type:String, listener:Function, useCapture:Boolean=false, priority:int=0):void { throw "native"; }
        public function removeEventListener(type:String, listener:Function, useCapture:Boolean=false):void { throw "native"; }
    }
}
