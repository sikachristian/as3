package flash.events {
    public class FocusEvent extends Event {
        public static const FOCUS_IN:String="focusIn";
        public static const FOCUS_OUT:String="focusOut";
        public function FocusEvent(type:String,bubbles:Boolean=true,cancelable:Boolean=false){super(type,bubbles,cancelable);}
    }
}
