import assert from "node:assert/strict";
import { MovieClip } from "../packages/runtime/index.js";
export function movieclip() {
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
  a.nextFrame();
  a.prevFrame();
  assert.throws(() => a.gotoAndPlay("no"), /Unknown frame/);
}
