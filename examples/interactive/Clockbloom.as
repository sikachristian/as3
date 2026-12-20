// Clockbloom • frame 1. The six labeled frames are editable game screens.
import flash.accessibility.AccessibilityProperties;
import flash.display.Graphics;
import flash.events.Event;
import flash.events.KeyboardEvent;
import flash.events.MouseEvent;
import flash.geom.Point;
import flash.media.Sound;
import flash.net.URLRequest;

stop();
if (initialized) return;
initialized = true;

var bugs:Array = [bug0, bug1, bug2, bug3, bug4, bug5, bug6, bug7, bug8, boss];
var badges:Array = [tag0, tag1, tag2, tag3, tag4, tag5, tag6, tag7, tag8, crownMark];
var tiles:Array = [tile0, tile1, tile2, tile3];
var marks:Array = ["Dash", "Slash", "Vee", "Loop"];
var colors:Array = [0x60f5eb, 0xff98ac, 0xffda68, 0xc8adff];
var icons:Array = [invention0, invention1, invention2];
var captions:Array = [perkName0, perkName1, perkName2];
var details:Array = [perkBody0, perkBody1, perkBody2];
var partNames:Array = ["Spare petals", "Slow gears", "Quick wind", "Prism", "Gust", "Overdrive"];
var partInfo:Array = [
    "Raise max health by 2\nand restore 3 health.",
    "All insects move\n20% slower.",
    "Charge Time stop in\n3 hits instead of 5.",
    "Every fourth hit strikes\nall enemies.",
    "Push insects back\nwith every hit.",
    "Double your score\nfor each hit."
];
var sounds:Array = [];
for (var sample:int = 0; sample < 9; sample++) {
    sounds.push(new Sound(new URLRequest("note" + sample)));
}
var muted:Boolean = false;
var wave:int = 0, score:int = 0, best:int = 0, streak:int = 0, hits:int = 0;
var health:int = 5, capacity:int = 5, reserve:int = 0, cost:int = 5;
var launched:int = 0, cleared:int = 0, waitFrames:int = 0;
var queenLife:int = 0, queenMax:int = 12;
var shielded:Boolean = false;
var totals:Array = [0, 6, 10, 14, 0];
var intervals:Array = [0, 127, 91, 65];
var signals:Array = [], speeds:Array = [], lanes:Array = [];
var upgrades:Array = [], offers:Array = [], particles:Array = [];
var age:int = 0, frameCount:int = 0, frozen:int = 0, damageFlash:int = 0;
var drawPoints:Array = [], fade:int = 0, cooldown:int = 0;
var fx:Graphics = bursts.graphics, ink:Graphics = trail.graphics;
var held:Array = [];
var statusTime:int = 0;

function note(index:int):void {
    if (!muted) sounds[index].play();
}
function soundSwitch():void {
    muted = !muted;
    soundOn.visible = !muted;
    soundOff.visible = muted;
    soundOff.alpha = 1;
    note(0);
}
function say(message:String, duration:int):void {
    notice.text = message;
    statusTime = duration;
}
function updatePanel():void {
    lifeReadout.text = health + " / " + capacity;
    lifeBar.scaleX = health / capacity;
    scoreReadout.text = String(score);
    waveReadout.text = "Wave " + wave + " / 4";
    if (wave == 4) {
        goalReadout.text = shielded ? "SHIELD ACTIVE" : "QUEEN   " + queenLife + " / " + queenMax;
        goalBar.scaleX = queenLife / queenMax;
    } else {
        goalReadout.text = cleared + " / " + totals[wave] + "   CLEARED";
        goalBar.scaleX = cleared / totals[wave];
    }
    chargeBar.scaleX = frozen > 0 ? frozen / 210 : reserve / cost;
    powerLabel.text = frozen > 0 ? "Frozen" : reserve == cost ? "Ready!" : "Time stop";
}
function cancelStroke():void {
    drawPoints = [];
    fade = 0;
    ink.clear();
}
function hideBug(i:int):void {
    bugs[i].visible = badges[i].visible = false;
}
function setMark(i:int, mark:int):void {
    signals[i] = mark;
    badges[i].gotoAndStop(mark + 1);
    badges[i].accessibilityProperties.name = (i == 9 ? "Queen" : "Insect") + " mark: " + marks[mark];
}
function positionBug(i:int):void {
    var bob:Point = Point.polar(i == 9 ? 19 : 11, age * 0.035 + i * 1.7);
    bugs[i].y = lanes[i] + bob.y;
    bugs[i].rotation = bob.x * 0.33;
    badges[i].x = bugs[i].x + (i == 9 ? 27 : 6);
    badges[i].y = bugs[i].y - (i == 9 ? 158 : 86);
}
function spawn(i:int, lane:Number, mark:int, speed:Number):void {
    bugs[i].visible = badges[i].visible = true;
    bugs[i].alpha = badges[i].alpha = 1;
    bugs[i].x = i == 9 ? 173 : 77;
    badges[i].scaleX = badges[i].scaleY = i == 9 ? 1.24 : 1;
    speeds[i] = speed * (upgrades[1] ? 0.8 : 1);
    lanes[i] = lane;
    setMark(i, mark);
    positionBug(i);
}
function launch():void {
    var lane:int = launched % 3;
    // Keep a full creature's width free for its badge, even after Gust.
    for (var j:int = 0; j < 9; j++) {
        if (bugs[j].visible && lanes[j] == 241 + lane * 142 && bugs[j].x < 213) return;
    }
    var kind:int = (launched + int(launched / 3) + wave - 1) % 3;
    for (var i:int = kind; i < 9; i += 3) {
        if (bugs[i].visible) continue;
        var mark:int = wave == 1 && launched < 4 ? launched : int(Math.random() * 4);
        var speed:Number = 0.94 + wave * 0.33 + (kind == 2 ? 0.29 : kind == 1 ? -0.12 : 0);
        spawn(i, 241 + lane * 142, mark, speed);
        launched++;
        waitFrames = intervals[wave];
        return;
    }
}
// During the two shield phases only the guards carry marks. Hiding the
// Queen's badge keeps it out of the flight path of the upper guard.
function raiseShield():void {
    shielded = true;
    crownMark.visible = false;
    var first:int = int(Math.random() * 4);
    spawn(0, 215, first, 2.4);
    spawn(2, 535, (first + 1 + int(Math.random() * 3)) % 4, 2.65);
    if (queenLife == 4) spawn(1, 377, (first + 2) % 4, 2.5);
    say("Clear the guards to break the shield", 190);
    updatePanel();
}
function checkShield():void {
    if (!shielded || bug0.visible || bug1.visible || bug2.visible) return;
    shielded = false;
    crownMark.visible = true;
    speeds[9] *= 1.35;
    say("Shield down! Strike the Queen", 100);
    updatePanel();
}
function motion(running:Boolean):void {
    var moving:Array = [clockFlower, conservatory, foliage];
    for (var i:int = 0; i < bugs.length; i++) moving.push(bugs[i]);
    for (var n:int = 0; n < moving.length; n++) {
        if (running) moving[n].play();
        else moving[n].stop();
    }
}
function beginWave():void {
    wave++;
    shielded = false;
    motion(true);
    age = launched = cleared = damageFlash = frozen = cooldown = 0;
    waitFrames = 0;
    particles = [];
    cancelStroke();
    fx.clear();
    for (var i:int = 0; i < bugs.length; i++) hideBug(i);
    gotoAndStop("defend");
    if (wave == 4) {
        queenLife = queenMax;
        spawn(9, 365, int(Math.random() * 4), 0.38);
        say("Stop the Brass Queen before she reaches the flower!", 190);
    } else {
        launch();
        say(wave == 1 ? "Draw a dash anywhere, tap Dash or press 1" : "Wave " + wave + "   •   " + totals[wave] + " insects", 185);
    }
    updatePanel();
    note(4);
}
function startRun():void {
    health = capacity = cost = 5;
    wave = score = streak = hits = reserve = 0;
    upgrades = [];
    beginWave();
}
function workshop():void {
    cancelStroke();
    fx.clear();
    offers = [];
    if (wave == 1) offers = [0, 1, 2];
    if (wave == 2) offers = [3, 4, 5];
    if (wave == 3) {
        var available:Array = [];
        for (var k:int = 0; k < 6; k++) if (!upgrades[k]) available.push(k);
        while (offers.length < 3) {
            offers.push(available.splice(int(Math.random() * available.length), 1)[0]);
        }
    }
    for (var i:int = 0; i < 3; i++) {
        icons[i].gotoAndStop(offers[i] + 1);
        captions[i].text = partNames[offers[i]];
        details[i].text = partInfo[offers[i]];
    }
    nextWave.text = wave == 3 ? "Up next   •   The Brass Queen" : "Up next   •   Wave " + (wave + 1);
    gotoAndStop("workshop");
    note(5);
}
function installPart(slot:int):void {
    var part:int = offers[slot];
    upgrades[part] = true;
    if (part == 0) {
        capacity += 2;
        health = Math.min(capacity, health + 3);
    }
    if (part == 2) {
        cost = 3;
        reserve = Math.min(reserve, cost);
    }
    beginWave();
}
function pauseRun():void {
    cancelStroke();
    gotoAndStop(currentFrame == 2 ? "paused" : "defend");
    motion(currentFrame == 2 && frozen == 0);
}
function finishRun(won:Boolean):void {
    cancelStroke();
    fx.clear();
    motion(true);
    best = Math.max(score, best);
    resultTitle.text = won ? "Garden saved!" : "Time ran out";
    resultInfo.text = won ? "The Brass Queen has fallen. The clock keeps ticking." :
        (wave == 4 && health > 0 ? "The Queen reached the flower." : "The flower lost its last petal in wave " + wave + ".");
    resultScore.text = "Score   " + score;
    resultBest.text = "Best this session   " + best;
    gotoAndStop("outcome");
    note(won ? 8 : 7);
}
function stopTime():void {
    if (frozen > 0) return;
    if (reserve < cost) {
        say("Time stop needs " + (cost - reserve) + " more " + (cost - reserve == 1 ? "hit" : "hits"), 90);
        return;
    }
    reserve = 0;
    frozen = 210;
    motion(false);
    say("Time stopped", 100);
    updatePanel();
    note(5);
}

// A single pulse reaches every matching badge. The Queen changes her mark
// between hits and her escorts can still damage the flower.
function cast(mark:int):void {
    if (cooldown > 0 || currentFrame != 2) return;
    var matched:int = 0;
    var prism:Boolean = upgrades[3] && hits % 4 == 3;
    for (var j:int = 0; j < bugs.length; j++) {
        if (badges[j].visible && signals[j] == mark) matched++;
    }
    cooldown = 10;
    if (matched == 0) {
        streak = 0;
        say(mark < 0 ? "Try one clean stroke" : marks[mark] + "   •   No matching mark", 68);
        return;
    }
    var earned:int = 0;
    streak++;
    hits++;
    if (frozen == 0) reserve = Math.min(cost, reserve + 1);
    var guardPhase:Boolean = false;
    for (var i:int = 0; i < bugs.length; i++) {
        if (!badges[i].visible) continue;
        if (signals[i] != mark && !prism) {
            if (upgrades[4] && i != 9) {
                bugs[i].x = Math.max(77, bugs[i].x - 46);
                positionBug(i);
            }
            continue;
        }
        particles.push([bugs[i].x, bugs[i].y, colors[signals[i]], 0]);
        earned += (i == 9 ? 180 : 100) + 10 * Math.min(streak - 1, 10);
        if (i == 9) {
            queenLife--;
            guardPhase = queenLife == 8 || queenLife == 4;
            if (queenLife > 0) setMark(i, (signals[i] + 1 + int(Math.random() * 3)) % 4);
        } else {
            cleared++;
            hideBug(i);
        }
    }
    if (upgrades[5]) earned *= 2;
    score += earned;
    say((prism ? "Prism" : marks[mark]) + "   +" + earned + (streak > 1 ? "     •     " + streak + " streak" : ""), 75);
    note(mark);
    updatePanel();
    if (guardPhase) raiseShield();
    else checkShield();
    if (wave == 4 && queenLife == 0) finishRun(true);
}
function paintEffects():void {
    fx.clear();
    if (frozen > 0) {
        fx.beginFill(0x6befff, 0.11);
        fx.drawRect(0, 0, 1152, 720);
        fx.endFill();
        chargeBar.scaleX = frozen / 210;
    }
    if (damageFlash > 0) {
        fx.beginFill(0xff4949, damageFlash * 0.014);
        fx.drawRect(0, 0, 1152, 720);
        fx.endFill();
        damageFlash--;
    }
    if (shielded) {
        fx.lineStyle(9, 0x67e9ee, 0.24);
        fx.drawCircle(boss.x, boss.y - 18, 134);
        fx.lineStyle(3, 0xaeffff, 0.95);
        fx.drawCircle(boss.x, boss.y - 18, 134);
        for (var bolt:int = 0; bolt < 10; bolt++) {
            var pos:Point = Point.polar(134, bolt * 0.628 + age * 0.019);
            fx.drawCircle(boss.x + pos.x, boss.y - 18 + pos.y, 5);
        }
    }
    for (var i:int = particles.length - 1; i >= 0; i--) {
        var p:Array = particles[i];
        var x:Number = p[0], y:Number = p[1], t:int = p[3];
        var a:Number = 1 - t / 26;
        if (t < 10) {
            fx.lineStyle(11, p[2], 0.3 * a);
            fx.moveTo(906, 297);
            fx.curveTo((x + 906) / 2, y - 80, x, y);
            fx.lineStyle(4, 0xfff9b5, a);
            fx.moveTo(906, 297);
            fx.curveTo((x + 906) / 2, y - 80, x, y);
        }
        fx.lineStyle(4 * a, p[2], a);
        fx.drawCircle(x, y, 12 + t * 2.1);
        fx.lineStyle(6 * a, 0xfff9d6, a);
        for (var k:int = 0; k < 9; k++) {
            var delta:Point = Point.polar((t + 5) * (k % 2 == 0 ? 3 : 4), 0.698 * k);
            fx.moveTo(x + delta.x, y + delta.y);
            fx.lineTo(x + delta.x * 0.83, y + delta.y * 0.83);
        }
        p[3]++;
        if (p[3] == 26) particles.splice(i, 1);
    }
}
function tick(event:Event):void {
    frameCount++;
    if (currentFrame == 1) {
        var drift:Point = Point.polar(12, frameCount / 38);
        scout.x = 645 + drift.x;
        scout.y = 406 + drift.y;
        outrider.x = 583 - drift.x * 0.55;
        outrider.y = 536 + drift.x;
        return;
    }
    if (currentFrame != 2) return;
    if (cooldown > 0) cooldown--;
    if (fade > 0) {
        fade--;
        trail.alpha = fade / 16;
        if (fade == 0) ink.clear();
    }
    if (statusTime > 0 && --statusTime == 0) {
        notice.text = reserve == cost ? "Time stop ready   •   Tap it or press Space" : "";
    }
    paintEffects();
    if (frozen > 0) {
        frozen--;
        if (frozen == 0) {
            motion(true);
            updatePanel();
        }
        return;
    }
    age++;
    if (waitFrames > 0) waitFrames--;
    if (waitFrames == 0 && launched < totals[wave]) launch();
    for (var i:int = 0; i < bugs.length; i++) {
        if (!bugs[i].visible) continue;
        bugs[i].x += speeds[i] * (i == 9 && shielded ? 0.45 : 1);
        positionBug(i);
        if (bugs[i].x < (i == 9 ? 700 : 793)) continue;
        if (i == 9) {
            finishRun(false);
            return;
        }
        health--;
        cleared++;
        streak = 0;
        damageFlash = 22;
        hideBug(i);
        note(6);
        say("The flower took a hit", 84);
        updatePanel();
        if (health == 0) {
            finishRun(false);
            return;
        }
    }
    checkShield();
    if (wave != 4 && cleared == totals[wave] && particles.length == 0 && damageFlash == 0) workshop();
}

// All input routes use the same state transitions and hit resolution.
function tileAt(x:Number, y:Number):int {
    if (y < 616 || y > 695 || x < 56 || x >= 764 || (x - 56) % 177 > 162) return -1;
    return int((x - 56) / 177);
}
function overButton(x:Number, y:Number, button:MovieClip, w:int):Boolean {
    return x >= button.x && x <= button.x + w && y >= button.y && y <= button.y + 68;
}
function press(e:MouseEvent):void {
    var x:Number = e.stageX, y:Number = e.stageY;
    cancelStroke();
    if (x >= 1000 && x <= 1060 && y >= 20 && y <= 80) {
        soundSwitch();
        return;
    }
    if (currentFrame == 1) {
        if (overButton(x, y, startButton, 228)) startRun();
        else if (overButton(x, y, guideButton, 190)) gotoAndStop("guide");
    } else if (currentFrame == 6) {
        if (x >= 460 && x <= 688 && y >= 526 && y <= 594) startRun();
        else if (x >= 65 && x <= 190 && y >= 62 && y <= 130) gotoAndStop("title");
    } else if (currentFrame == 2) {
        if (x >= 1070 && x <= 1130 && y >= 20 && y <= 80) pauseRun();
        else if (y >= 616 && y <= 695 && x >= 780 && x <= 1096) stopTime();
        else if (tileAt(x, y) >= 0) cast(tileAt(x, y));
        else {
            trail.alpha = 1;
            drawPoints = [new Point(x, y)];
        }
    } else if (currentFrame == 3) {
        if (x >= 96 && x < 1056 && (x - 96) % 328 < 304 && y >= 266 && y <= 614)
            installPart(int((x - 96) / 328));
    } else if (currentFrame == 4 && y >= 409 && y <= 478) {
        if (x >= 334 && x <= 560) pauseRun();
        else if (x >= 594 && x <= 804) startRun();
    } else if (currentFrame == 5 && y >= 490 && y <= 559) {
        if (x >= 88 && x <= 328) startRun();
        else if (x >= 354 && x <= 551) gotoAndStop("title");
    }
}
function addPoint(x:Number, y:Number):void {
    var start:Point = drawPoints[drawPoints.length - 1];
    var end:Point = new Point(x, y);
    if (Point.distance(start, end) < 3) return;
    drawPoints.push(end);
    ink.lineStyle(13, 0x47edea, 0.33);
    ink.moveTo(start.x, start.y);
    ink.lineTo(x, y);
    ink.lineStyle(5, 0xfff8cd, 1);
    ink.moveTo(start.x, start.y);
    ink.lineTo(x, y);
}
function move(e:MouseEvent):void {
    if (!e.buttonDown && drawPoints.length > 0) cancelStroke();
    if (drawPoints.length > 0) {
        if (drawPoints.length >= 512) cancelStroke();
        else addPoint(e.stageX, e.stageY);
    }
    var x:Number = e.stageX, y:Number = e.stageY;
    var hover:Boolean = x >= 1000 && x <= 1060 && y >= 20 && y <= 80;
    if (currentFrame == 1) {
        startButton.y = overButton(x, y, startButton, 228) ? 481 : 485;
        guideButton.y = overButton(x, y, guideButton, 190) ? 481 : 485;
        hover = hover || startButton.y < 485 || guideButton.y < 485;
    }
    if (currentFrame == 2) {
        var tile:int = tileAt(x, y);
        for (var i:int = 0; i < 4; i++) tiles[i].y = tile == i ? 612 : 616;
        hover = hover || tile >= 0 || (x >= 780 && x <= 1096 && y >= 616 && y < 695)
            || (x > 1070 && x < 1130 && y >= 20 && y <= 80);
    }
    inputSurface.buttonMode = hover;
}
function release(e:MouseEvent):void {
    if (drawPoints.length == 0) return;
    addPoint(e.stageX, e.stageY);
    cast(StrokeReader.read(drawPoints));
    drawPoints = [];
    fade = 16;
}
function outside(e:MouseEvent):void {
    cancelStroke();
}
function key(e:KeyboardEvent):void {
    var code:int = e.keyCode;
    if (e.ctrlKey || e.altKey || held[code]) return;
    held[code] = true;
    if (code == 77) soundSwitch();
    else if (code == 13 && (currentFrame == 1 || currentFrame == 5 || currentFrame == 6)) startRun();
    else if (code == 80 && (currentFrame == 2 || currentFrame == 4)) pauseRun();
    else if (currentFrame == 4 && code == 13) pauseRun();
    else if (currentFrame == 2 && code == 32) stopTime();
    else if (code >= 49 && code <= 52 && currentFrame == 2) cast(code - 49);
    else if (code >= 49 && code <= 51 && currentFrame == 3) installPart(code - 49);
    else return;
    e.preventDefault();
}
function keyUp(e:KeyboardEvent):void {
    held[e.keyCode] = false;
}

soundOff.visible = false;
for (var slot:int = 0; slot < badges.length; slot++) {
    badges[slot].stop();
    badges[slot].accessibilityProperties = new AccessibilityProperties();
}
for (var icon:int = 0; icon < icons.length; icon++) icons[icon].stop();
addEventListener(MouseEvent.MOUSE_DOWN, press);
addEventListener(MouseEvent.MOUSE_MOVE, move);
addEventListener(MouseEvent.MOUSE_UP, release);
addEventListener(MouseEvent.RELEASE_OUTSIDE, outside);
addEventListener(KeyboardEvent.KEY_DOWN, key);
addEventListener(KeyboardEvent.KEY_UP, keyUp);
addEventListener(Event.ENTER_FRAME, tick);
