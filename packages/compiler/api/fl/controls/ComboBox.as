package fl.controls {
    import fl.data.DataProvider;
    import flash.display.Sprite;
    public class ComboBox extends Sprite {
        public var enabled:Boolean;
        public var dataProvider:DataProvider;
        public var labelField:String;
        public var selectedIndex:int;
        public var selectedItem:Object;
        public function get selectedLabel():String {throw "native";}
        public function get value():String {throw "native";}
        public function get length():uint {throw "native";}
        public function setSize(width:Number,height:Number):void {throw "native";}
        public function addItem(item:Object):void {throw "native";}
        public function getItemAt(index:uint):Object {throw "native";}
        public function removeItemAt(index:uint):Object {throw "native";}
        public function removeAll():void {throw "native";}
    }
}
