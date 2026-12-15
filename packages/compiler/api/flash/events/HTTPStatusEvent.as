package flash.events {
    public class HTTPStatusEvent extends Event {
        public static const HTTP_STATUS:String="httpStatus";
        public function HTTPStatusEvent(type:String, bubbles:Boolean=false, cancelable:Boolean=false, status:int=0) {super(type,bubbles,cancelable);}
        public var status:int;
    }
}
