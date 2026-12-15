package flash.events {
    public class GeolocationEvent extends Event {
        public static const UPDATE:String="update";
        public var latitude:Number;
        public var longitude:Number;
        public var altitude:Number;
        public var horizontalAccuracy:Number;
        public var verticalAccuracy:Number;
        public var speed:Number;
        public var heading:Number;
        public var timestamp:Number;
        public function GeolocationEvent(type:String,bubbles:Boolean=false,cancelable:Boolean=false,latitude:Number=0,longitude:Number=0,altitude:Number=0,horizontalAccuracy:Number=0,verticalAccuracy:Number=0,speed:Number=0,heading:Number=0,timestamp:Number=0) {super(type,bubbles,cancelable);}
    }
}
