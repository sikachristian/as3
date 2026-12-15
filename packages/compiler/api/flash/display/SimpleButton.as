package flash.display {
    public class SimpleButton extends InteractiveObject {
        public var upState:DisplayObject;
        public var overState:DisplayObject;
        public var downState:DisplayObject;
        public var hitTestState:DisplayObject;
        public var enabled:Boolean;
        public var useHandCursor:Boolean;
        public function SimpleButton(upState:DisplayObject=null,overState:DisplayObject=null,downState:DisplayObject=null,hitTestState:DisplayObject=null) {}
    }
}
