package flash.display {
    import flash.geom.Matrix;
    public class Graphics {
        public function beginGradientFill(type:String,colors:Array,alphas:Array,ratios:Array,matrix:Matrix=null,spreadMethod:String="pad",interpolationMethod:String="rgb",focalPointRatio:Number=0):void {throw "native";}
        public function clear():void {throw "native";}
        public function beginFill(color:uint,alpha:Number=1):void {throw "native";}
        public function endFill():void {throw "native";}
        public function lineStyle(thickness:Number=0,color:uint=0,alpha:Number=1):void {throw "native";}
        public function moveTo(x:Number,y:Number):void {throw "native";}
        public function lineTo(x:Number,y:Number):void {throw "native";}
        public function curveTo(cx:Number,cy:Number,x:Number,y:Number):void {throw "native";}
        public function cubicCurveTo(a:Number,b:Number,c:Number,d:Number,x:Number,y:Number):void {throw "native";}
        public function drawPath(commands:Vector.<int>, data:Vector.<Number>, winding:String="evenOdd"):void {throw "native";}
        public function drawRect(x:Number,y:Number,width:Number,height:Number):void {throw "native";}
        public function drawRoundRect(x:Number,y:Number,width:Number,height:Number,ellipseWidth:Number,ellipseHeight:Number=0):void {throw "native";}
        public function drawCircle(x:Number,y:Number,radius:Number):void {throw "native";}
        public function drawEllipse(x:Number,y:Number,width:Number,height:Number):void {throw "native";}
    }
}
