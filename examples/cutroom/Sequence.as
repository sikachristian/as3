package {
    // All times in the edit list are integer frames. Only the media deck
    // needs seconds. Each region holds a source reference, never a copy.
    public class Sequence {
        public var clips:Array = [];
        public var markers:Array = [];
        public var volumes:Array = [1, 1, 1, 1];
        public var pans:Array = [0, 0, 0, 0];
        public var mute:Array = [false, false, false, false];
        public var solo:Array = [false, false, false, false];
        public var locked:Array = [false, false, false, false];
        public var media:Array = [];
        public var undoStack:Array = [];
        public var redoStack:Array = [];
        public var fps:int = 30;
        public var selected:int = -1;
        public var warning:String = "";
        public function Sequence() {}

        public function frames(id:int):int {
            return Math.max(1, int(media[id].duration * fps));
        }
        public function end(track:int = -1):int {
            var result:int = 0;
            for each (var c:Array in clips)
                if (track < 0 || c[1] == track) result = Math.max(result, c[2] + c[4]);
            return result;
        }
        public function state():Object {
            var copy:Array = [];
            for each (var c:Array in clips) copy.push(c.slice());
            return {regions:copy, marks:markers.slice(), levels:volumes.slice(),
                balance:pans.slice(), muted:mute.slice(), solos:solo.slice(), locks:locked.slice()};
        }
        // Verify an incoming session before replacing the live sequence.
        public function valid(data:*, files:Array):Boolean {
            if (!(data.regions is Array) || data.regions.length > 48 ||
                !(data.marks is Array) || data.marks.length > 4096 ||
                !(data.ins is Array) || data.ins.length != files.length ||
                !(data.outs is Array) || data.outs.length != files.length ||
                [960,1280,1920].indexOf(data.width) < 0) return false;
            var trial:Sequence = new Sequence();
            trial.media = files;
            for (var i:int=0; i<files.length; i++) {
                if (!whole(data.ins[i]) || !whole(data.outs[i]) ||
                    data.ins[i] >= data.outs[i] || data.outs[i] > trial.frames(i)) return false;
            }
            for each (var m:* in data.marks) if (!whole(m)) return false;
            for each (var row:* in data.regions) {
                if (!(row is Array) || row.length != 8 || !(row[7] is Boolean)) return false;
                for (i=0; i<7; i++) if (!whole(row[i])) return false;
                if (row[0] >= files.length || row[5] > 3 ||
                    [6,12,24].indexOf(row[6]) < 0 || !trial.accepts(row,-1)) return false;
                trial.clips.push(row);
            }
            for each (var group:* in [data.levels,data.balance,data.muted,data.solos,data.locks])
                if (!(group is Array) || group.length != 4) return false;
            for (i=0; i<4; i++) {
                if (!(data.levels[i] is Number) || data.levels[i] < 0 || data.levels[i] > 1.25 ||
                    !(data.balance[i] is Number) || data.balance[i] < -1 || data.balance[i] > 1 ||
                    !(data.muted[i] is Boolean) || !(data.solos[i] is Boolean) ||
                    !(data.locks[i] is Boolean)) return false;
            }
            return true;
        }
        private function whole(n:*):Boolean {
            return n is Number && n >= 0 && n <= 2592000 && n == int(n);
        }
        public function restore(data:*):void {
            clips = data.regions;
            markers = data.marks;
            volumes = data.levels;
            pans = data.balance;
            mute = data.muted;
            solo = data.solos;
            locked = data.locks;
            selected = -1;
        }
        public function remember():void {
            undoStack.push(state());
            if (undoStack.length > 80) undoStack.shift();
            redoStack = [];
        }
        public function history(back:Boolean):void {
            var from:Array = back ? undoStack : redoStack;
            var to:Array = back ? redoStack : undoStack;
            if (!from.length) return;
            to.push(state());
            restore(from.pop());
        }
        // Region layout: asset, track, sequence start, source in, length,
        // transition, transition length, linked audio fade.
        public function accepts(c:Array, ignore:int):Boolean {
            if (c[1] < 0 || c[1] > 3 || locked[c[1]]) warning = "Choose an unlocked track";
            else if (c[1] < 2 && !media[c[0]].video) warning = "Drag music to A1 or A2";
            else if (c[1] >= 2 && !media[c[0]].peaks.length) warning = "This source has no audio";
            else if (c[2]+c[4] > 2592000) warning = "Sequence exceeds 24 hours";
            else if (c[2] < 0 || c[3] < 0 || c[4] < 1 || c[3] + c[4] > frames(c[0]))
                warning = "Trim inside the source range";
            else {
                for (var i:int = 0; i < clips.length; i++) {
                    var b:Array = clips[i];
                    if (ignore != i && b[1] == c[1] && c[2] < b[2]+b[4] && b[2] < c[2]+c[4]) {
                        warning = "That space is occupied. Try another track.";
                        return false;
                    }
                }
                return true;
            }
            return false;
        }
        public function place(c:Array, replace:int):Boolean {
            if (replace < 0 && clips.length >= 48) { warning = "Sequence limit of 48 regions reached"; return false; }
            if (!accepts(c, replace)) return false;
            remember();
            selected = replace < 0 ? clips.length : replace;
            clips[selected] = c;
            return true;
        }
        public function at(track:int, frame:int):int {
            for (var i:int = 0; i < clips.length; i++) {
                var c:Array = clips[i];
                if (c[1] == track && frame >= c[2] && frame < c[2]+c[4]) return i;
            }
            return -1;
        }
        public function split(frame:int):Boolean {
            if (selected < 0 || clips.length >= 48) return false;
            var c:Array = clips[selected];
            var n:int = frame - c[2];
            if (locked[c[1]] || n <= 0 || n >= c[4]) return false;
            remember();
            var tail:Array = c.slice();
            tail[2] += n;
            tail[3] += n;
            tail[4] -= n;
            tail[5] = 0;
            c[4] = n;
            selected = clips.length;
            clips.push(tail);
            return true;
        }
        public function remove(ripple:Boolean):void {
            if (selected < 0) return;
            var c:Array = clips[selected];
            if (locked[c[1]]) return;
            remember();
            clips.splice(selected, 1);
            if (ripple) {
                for each (var b:Array in clips)
                    if (b[1] == c[1] && b[2] >= c[2]+c[4]) b[2] -= c[4];
            }
            selected = -1;
        }
        public function mark(frame:int):void {
            remember();
            var i:int = markers.indexOf(frame);
            if (i >= 0) markers.splice(i, 1);
            else if (markers.length < 4096) markers.push(frame);
        }
        public function gain(track:int):Number {
            if (mute[track] || (solo.indexOf(true) >= 0 && !solo[track])) return 0;
            return volumes[track];
        }
        public function soundtrack():Array {
            var result:Array = [];
            for each (var c:Array in clips) {
                var t:int = c[1];
                if (gain(t) > 0 && media[c[0]].peaks.length)
                    result.push([c[0], t, c[2]/fps, c[3]/fps, c[4]/fps,
                        gain(t), pans[t], c[7] ? c[6]/fps : 0]);
            }
            return result;
        }
        // V1 is the base. V2 composites above it. The export and the Program
        // monitor both ask this function for the exact same frame recipe.
        public function picture(frame:int):Array {
            var layers:Array = [];
            for (var t:int = 1; t >= 0; t--) {
                var id:int = at(t, frame);
                if (id < 0) continue;
                var c:Array = clips[id];
                var elapsed:int = frame - c[2];
                var mix:Number = Math.min(1, (elapsed+1)/Math.min(c[4],c[6]));
                var effect:int = c[5];
                if (effect > 0 && mix < 1 && effect != 2) {
                    var prev:int = at(t, c[2]-1);
                    if (prev >= 0) {
                        var b:Array = clips[prev];
                        var previousFrame:int = Math.min(frames(b[0])-1,b[3]+b[4]+elapsed);
                        layers.push([prev,b[0],previousFrame/fps,1,1]);
                    }
                }
                layers.push([id,c[0],(c[3]+elapsed)/fps,effect == 1 || effect == 2 ? mix : 1,effect == 3 ? mix : 1]);
            }
            return layers;
        }
    }
}
