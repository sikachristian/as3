package flash.events {
    public class MouseEvent extends Event {
        public function MouseEvent(type:String, bubbles:Boolean=true, cancelable:Boolean=false) {super(type,bubbles,cancelable);}
        public static const CLICK:String = "click";
    }
}
