package fl.data {
    import flash.events.EventDispatcher;
    public class DataProvider extends EventDispatcher {
        public function DataProvider(value:Object=null) {}
        public function get length():uint {throw "native";}
        public function addItem(item:Object):void {throw "native";}
        public function addItemAt(item:Object,index:uint):void {throw "native";}
        public function getItemAt(index:uint):Object {throw "native";}
        public function getItemIndex(item:Object):int {throw "native";}
        public function removeItemAt(index:uint):Object {throw "native";}
        public function removeAll():void {throw "native";}
        public function replaceItemAt(item:Object,index:uint):Object {throw "native";}
        public function toArray():Array {throw "native";}
    }
}
