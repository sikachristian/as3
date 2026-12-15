package flash.events {
    public class ProgressEvent extends Event {
        public static const PROGRESS:String="progress";
        public function ProgressEvent(type:String, bubbles:Boolean=false, cancelable:Boolean=false, bytesLoaded:Number=0, bytesTotal:Number=0) {super(type,bubbles,cancelable);}
        public var bytesLoaded:Number;
        public var bytesTotal:Number;
    }
}
