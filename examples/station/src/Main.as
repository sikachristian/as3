package {
    import flash.display.MovieClip;
    import flash.events.Event;

    public class Main extends MovieClip {
        public var ticks:int = 0;

        public function Main() {
            addEventListener(Event.ENTER_FRAME, update);
        }

        private function update(event:Event):void {
            ticks++;
            signal.x = 55 + ticks % 24 * 3;
        }
    }
}
