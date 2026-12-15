package flash.net {
    import flash.events.EventDispatcher;
    public class URLLoader extends EventDispatcher {
        public function URLLoader(request:URLRequest=null) {}
        public var data:*;
        public var dataFormat:String;
        public var bytesLoaded:uint;
        public var bytesTotal:uint;
        public function load(request:URLRequest):void {throw "native";}
        public function close():void {throw "native";}
    }
}
