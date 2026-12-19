import { Point } from "./graphics.js";

export class Rectangle {
  constructor(x = 0, y = 0, width = 0, height = 0) {
    this.setTo(x, y, width, height);
  }
  setTo(x, y, width, height) {
    Object.assign(this, { x, y, width, height });
  }
  get topLeft() {
    return new Point(this.left, this.top);
  }
  set topLeft(p) {
    this.left = p.x;
    this.top = p.y;
  }
  get bottomRight() {
    return new Point(this.right, this.bottom);
  }
  set bottomRight(p) {
    this.right = p.x;
    this.bottom = p.y;
  }
  get size() {
    return new Point(this.width, this.height);
  }
  set size(p) {
    this.width = p.x;
    this.height = p.y;
  }
  copyFrom(r) {
    this.setTo(r.x, r.y, r.width, r.height);
  }
  offsetPoint(p) {
    this.offset(p.x, p.y);
  }
  inflatePoint(p) {
    this.inflate(p.x, p.y);
  }
  toString() {
    return (
      "(x=" +
      this.x +
      ", y=" +
      this.y +
      ", w=" +
      this.width +
      ", h=" +
      this.height +
      ")"
    );
  }
  get left() {
    return this.x;
  }
  get top() {
    return this.y;
  }
  get right() {
    return this.x + this.width;
  }
  get bottom() {
    return this.y + this.height;
  }
  set left(n) {
    this.width = this.right - n;
    this.x = n;
  }
  set top(n) {
    this.height = this.bottom - n;
    this.y = n;
  }
  set right(n) {
    this.width = n - this.x;
  }
  set bottom(n) {
    this.height = n - this.y;
  }
  clone() {
    return new Rectangle(this.x, this.y, this.width, this.height);
  }
  equals(other) {
    return (
      this.x === other.x &&
      this.y === other.y &&
      this.width === other.width &&
      this.height === other.height
    );
  }
  isEmpty() {
    return this.width <= 0 || this.height <= 0;
  }
  setEmpty() {
    this.setTo(0, 0, 0, 0);
  }
  contains(x, y) {
    return x >= this.x && y >= this.y && x < this.right && y < this.bottom;
  }
  containsPoint(p) {
    return this.contains(p.x, p.y);
  }
  containsRect(r) {
    return (
      r.x >= this.x &&
      r.y >= this.y &&
      r.right <= this.right &&
      r.bottom <= this.bottom
    );
  }
  offset(dx, dy) {
    this.x += dx;
    this.y += dy;
  }
  inflate(dx, dy) {
    this.offset(-dx, -dy);
    this.width += 2 * dx;
    this.height += 2 * dy;
  }
  intersection(r) {
    const x = Math.max(this.x, r.x),
      y = Math.max(this.y, r.y);
    const result = new Rectangle(
      x,
      y,
      Math.min(this.right, r.right) - x,
      Math.min(this.bottom, r.bottom) - y,
    );
    return result.isEmpty() ? new Rectangle() : result;
  }
  intersects(r) {
    return !this.intersection(r).isEmpty();
  }
  union(r) {
    if (this.isEmpty()) return r.clone();
    if (r.isEmpty()) return this.clone();
    const x = Math.min(this.x, r.x),
      y = Math.min(this.y, r.y);
    return new Rectangle(
      x,
      y,
      Math.max(this.right, r.right) - x,
      Math.max(this.bottom, r.bottom) - y,
    );
  }
}
