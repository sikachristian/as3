package flash.text {
    import flash.display.InteractiveObject;
    public class TextField extends InteractiveObject {
        public var text:String;
        public function get length():int {throw "native";}
        public function get caretIndex():int {throw "native";}
        public function get selectionBeginIndex():int {throw "native";}
        public function get selectionEndIndex():int {throw "native";}
        public function appendText(value:String):void {throw "native";}
        public function setSelection(beginIndex:int, endIndex:int):void {throw "native";}
        public function replaceSelectedText(value:String):void {throw "native";}
    }
}
