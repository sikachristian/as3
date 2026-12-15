package flash.events {
    public class AccelerometerEvent extends Event {
        public static const UPDATE:String="update";
        public var timestamp:Number;
        public var accelerationX:Number;
        public var accelerationY:Number;
        public var accelerationZ:Number;
        public function AccelerometerEvent(type:String,bubbles:Boolean=false,cancelable:Boolean=false,timestamp:Number=0,accelerationX:Number=0,accelerationY:Number=0,accelerationZ:Number=0) {super(type,bubbles,cancelable);}
    }
}
