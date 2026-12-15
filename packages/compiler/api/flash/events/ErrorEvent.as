package flash.events {
    public class ErrorEvent extends Event {
        public static const ERROR:String="error";
        public function ErrorEvent(type:String, bubbles:Boolean=false, cancelable:Boolean=false, text:String="", id:int=0) {super(type,bubbles,cancelable);}
        public var text:String;
        public var errorID:int;
    }
}
