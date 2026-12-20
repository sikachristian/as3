import assert from "node:assert/strict";
import {
  pose,
  Point,
  Rectangle,
  MovieClip,
  Event,
  MouseEvent,
  KeyboardEvent,
} from "../packages/runtime/index.js";
import { createTick } from "../packages/runtime/player-clock.js";
import { applyFrame } from "../packages/runtime/clip-timeline.js";
import { transforms } from "../packages/runtime/keyframes.js";

function nestedTick() {
  const root = new MovieClip(), old = new MovieClip(), next = new MovieClip();
  root.addChild(old);
  const tick = createTick(root, [], false, false);
  const log = [];
  old.addEventListener(Event.EXIT_FRAME, () => log.push("old"));
  next.addEventListener(Event.EXIT_FRAME, () => log.push("new"));
  function swap() {
    root.removeEventListener(Event.ENTER_FRAME, swap);
    root.removeChild(old);
    root.addChild(next);
    tick();
  }
  root.addEventListener(Event.ENTER_FRAME, swap);
  tick();
  tick();
  assert.deepEqual(log, ["new", "old", "new"]);
}

function playbackEdits() {
  const keys = {
    1: { x: 2, visible: true, tween: true },
    5: { x: 12, visible: true, channels: ["x"], tween: true },
    12: { x: 20, visible: false, alpha: 0 },
  };
  const placement = { keys, y: 7 };
  const child = { placement };
  const clip = { children: [child], _fps: 30 };
  function check(frame) {
    clip._frame = frame;
    applyFrame(clip);
    const expected = pose(placement, frame);
    for (const k of transforms) assert.equal(child[k], expected[k], k);
    assert.equal(child._shown, expected.visible);
    assert.deepEqual(child._shape, expected.shape);
    assert.deepEqual(child._colorEffect, expected.colorEffect);
  }
  check(12);
  check(4);
  keys[1].shearX = 10;
  check(1);
  delete keys[1].shearX;
  keys[8] = { visible: true, x: 0, colorEffect: { alpha: 0.5 } };
  check(8);
  check(6);
  delete keys[8];
  check(6);
}

export function movieclip() {
  nestedTick();
  playbackEdits();
  const path = [
    [0, 0, 0],
    [30, 0, 30],
    [30, 40, 70],
  ];
  const guided = { x: 12, keys: { 3: { visible: true } }, motionPath: path };
  assert.equal(pose(guided, 3).x, 12);
  guided.keys[10] = { visible: true };
  assert.equal(pose(guided, 1).x, 12);
  assert.equal(pose(guided, 8).x, 30);
  assert.equal(pose(guided, 8).y, 20);

  const origin = new Point(),
    p = new Point(3, 4);
  assert.equal(Point.distance(origin, p), 5);
  assert(Point.interpolate(p, origin, 1).equals(p));
  assert(Point.interpolate(p, origin, 0).equals(origin));
  assert(Point.interpolate(p, origin, 0.25).equals(new Point(0.75, 1)));
  assert(Math.abs(Point.polar(3, Math.PI / 2).y - 3) < 1e-9);
  origin.normalize(8);
  assert.equal(origin.length, 0);
  p.normalize(10);
  assert.equal(p.toString(), "(x=6, y=8)");
  origin.copyFrom(p);
  p.offset(-1, 2);
  assert(!p.equals(origin));
  assert.equal(origin.x, 6);
  const box = new Rectangle(2, 2, 8, 9);
  box.topLeft = p;
  assert(box.bottomRight.equals(new Point(10, 11)));
  box.bottomRight = new Point(12, 16);
  assert(box.size.equals(new Point(7, 6)));
  box.size = new Point(1, 3);
  box.offsetPoint(new Point(-2, -4));
  box.inflatePoint(new Point(2, 1));
  const other = new Rectangle();
  other.copyFrom(box);
  box.setEmpty();
  assert.equal(other.toString(), "(x=1, y=5, w=5, h=5)");
  assert(other.topLeft.equals(new Point(1, 5)));
  const rect = new Rectangle(2, 2, 8, 8);
  rect.left = 1;
  rect.top = 1;
  rect.right = 11;
  rect.bottom = 11;
  assert(rect.containsPoint({ x: 1, y: 1 }));
  assert(!rect.contains(11, 10));
  const next = new Rectangle(9, 9, 3, 3);
  assert(rect.intersection(next).equals(new Rectangle(9, 9, 2, 2)));
  assert(rect.intersects(next));
  assert(rect.union(next).containsRect(next));
  rect.inflate(1, 1);
  assert(rect.equals(new Rectangle(0, 0, 12, 12)));
  next.setEmpty();
  assert(!rect.intersects(next));
  assert(next.union(rect).equals(rect) && rect.union(next).equals(rect));
  const empty = new KeyboardEvent("keyDown");
  assert.equal(empty.clone().keyCode, 0);
  const key = new KeyboardEvent(
    "keyUp",
    true,
    true,
    65,
    65,
    1,
    true,
    false,
    true,
  );
  assert.deepEqual(key.clone(), key);
  const scene = new MovieClip(),
    group = new MovieClip(),
    leaf = new MovieClip();
  scene._stage = scene;
  const history = [];
  for (const type of [Event.ADDED, Event.REMOVED]) {
    scene.addEventListener(type, (e) => {
      assert.equal(e.target.parent, scene);
      history.push(e.type);
    });
  }
  for (const type of [Event.ADDED_TO_STAGE, Event.REMOVED_FROM_STAGE])
    leaf.addEventListener(type, (e) => history.push(e.type));
  group.addChild(leaf);
  scene.addChild(group);
  scene.setChildIndex(group, 0);
  scene.addChild(new MovieClip());
  assert.throws(() => scene.removeChildren(1, 0), RangeError);
  group.addEventListener(Event.REMOVED, () =>
    assert.throws(() => scene.removeChild(group), /Reentrant/),
  );
  scene.removeChildren(0, 0);
  assert.equal(scene.numChildren, 1);
  scene.removeChildren();
  assert.equal(scene.numChildren, 0);
  assert.deepEqual(history, [
    "added",
    "addedToStage",
    "added",
    "removed",
    "removedFromStage",
    "removed",
  ]);
  const parent = new MovieClip(),
    a = new MovieClip(),
    b = new MovieClip(),
    c = new MovieClip();
  a.name = "first";
  b.name = "second";
  assert.equal(a.currentLabel, null);
  assert.equal(a.currentFrameLabel, null);
  assert.equal(a.framesLoaded, 1);
  assert.equal(a.root, a);
  assert.equal(a.isPlaying, false);
  assert.equal(parent.addChild(a), a);
  parent.addChild(b);
  assert.equal(parent.getChildByName("first"), a);
  assert.equal(parent.getChildByName("none"), null);
  assert.equal(parent.getChildAt(1), b);
  parent.addChildAt(c, 1);
  assert.equal(parent.numChildren, 3);
  parent.setChildIndex(c, 0);
  assert.equal(parent.getChildIndex(c), 0);
  parent.swapChildren(a, b);
  assert.equal(parent.getChildAt(1), b);
  parent.swapChildrenAt(0, 2);
  assert.equal(parent.getChildAt(0), a);
  a.addChild(b);
  assert.equal(parent.numChildren, 2);
  assert(parent.contains(b));
  const seen = [];
  const handler = (e) => {
    assert.equal(e.target, b);
    seen.push([e.currentTarget.name, e.eventPhase]);
    e.preventDefault();
  };
  parent.addEventListener("tap", handler, true);
  assert(b.willTrigger("tap"));
  assert(!b.hasEventListener("tap"));
  assert(!b.willTrigger("other"));
  a.addEventListener("tap", handler, true);
  b.addEventListener("tap", handler);
  b.addEventListener("tap", handler);
  b.addEventListener("tap", () => seen.push("first"), false, 2);
  parent.addEventListener("tap", handler);
  a.addEventListener("tap", handler);
  const tap = new Event("tap", true, true);
  assert.equal(b.dispatchEvent(tap), false);
  assert(tap.isDefaultPrevented());
  assert.deepEqual(seen, [
    ["", 1],
    ["first", 1],
    "first",
    ["second", 2],
    ["first", 3],
    ["", 3],
  ]);
  seen.length = 0;
  parent.removeEventListener("tap", handler, true);
  a.addEventListener("tap", (e) => e.stopPropagation(), true);
  assert(!b.dispatchEvent(tap));
  assert.deepEqual(seen, [["first", 1]]);
  const click = new MouseEvent("click");
  b.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopImmediatePropagation();
  });
  b.addEventListener("click", () => assert.fail());
  assert(b.dispatchEvent(click));
  assert(b.dispatchEvent(click));
  assert(b.dispatchEvent(new Event("local")));

  assert.equal(b.parent, a);
  assert.equal(b.root, parent);
  assert.throws(() => b.addChild(parent), /cycle/);
  assert.throws(() => a.addChildAt(c, 5), RangeError);
  assert.throws(() => a.getChildAt(-1), RangeError);
  assert.throws(() => a.setChildIndex(b, 8), RangeError);
  assert.throws(() => parent.removeChild(b), /direct child/);
  assert.equal(parent.removeChildAt(1), c);
  assert.equal(c.parent, null);
  assert.equal(a.removeChild(b), b);
  assert(!parent.contains(b));
  parent.addChildAt(a, parent.numChildren);
  assert.equal(parent.numChildren, 1);
  assert.equal(a.gotoAndStop(1), undefined);
  assert.throws(() => a.enter(2), /Unknown frame/);
  a.nextFrame();
  a.prevFrame();
  assert.throws(() => a.gotoAndPlay("no"), /Unknown frame/);
}
