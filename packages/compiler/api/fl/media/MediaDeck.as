package fl.media {
    import flash.display.MovieClip;
    // The host owns local file handles and codecs. AS3 owns every edit.
    public class MediaDeck {
        public function MediaDeck(onFiles:Function, onStatus:Function, validate:Function) {}
        public function browse():void { throw "native"; }
        public function save(project:Object):void { throw "native"; }
        public function show(surface:MovieClip, layers:Array, moving:Boolean):void { throw "native"; }
        public function thumbnail(surface:MovieClip, id:int):void { throw "native"; }
        public function listen(cues:Array, start:Number):void { throw "native"; }
        public function level(track:int):Number { throw "native"; }
        public function stop():void { throw "native"; }
        public function render(format:String, width:int, fps:int, seconds:Number, picture:Function, cues:Array):void { throw "native"; }
        public function cancel():void { throw "native"; }
    }
}
