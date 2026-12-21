export declare class Event {
  static readonly OPEN: string;
  static readonly COMPLETE: string;
  static readonly CHANGE: string;
  static readonly ADDED: string;
  static readonly REMOVED: string;
  static readonly ADDED_TO_STAGE: string;
  static readonly REMOVED_FROM_STAGE: string;
  static readonly ENTER_FRAME: string;
  static readonly EXIT_FRAME: string;
  constructor(type: string, bubbles?: boolean, cancelable?: boolean);
  readonly type: string;
  readonly bubbles: boolean;
  readonly cancelable: boolean;
  readonly target: EventDispatcher | undefined;
  readonly currentTarget: EventDispatcher | undefined;
  readonly eventPhase: number | undefined;
  clone(): Event;
  stopPropagation(): void;
  stopImmediatePropagation(): void;
  preventDefault(): void;
  isDefaultPrevented(): boolean;
}
export declare class KeyboardEvent extends Event {
  static readonly KEY_DOWN: string;
  static readonly KEY_UP: string;
  readonly charCode: number;
  readonly keyCode: number;
  readonly keyLocation: number;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
  constructor(
    type: string,
    bubbles?: boolean,
    cancelable?: boolean,
    charCode?: number,
    keyCode?: number,
    keyLocation?: number,
    ctrlKey?: boolean,
    altKey?: boolean,
    shiftKey?: boolean,
  );
  clone(): KeyboardEvent;
}
export declare class MouseEvent extends Event {
  static readonly MOUSE_OVER: string;
  static readonly MOUSE_OUT: string;
  static readonly ROLL_OVER: string;
  static readonly ROLL_OUT: string;
  static readonly DOUBLE_CLICK: string;
  static readonly MOUSE_WHEEL: string;
  readonly delta: number;
  readonly relatedObject: DisplayObject | null;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  static readonly CLICK: string;
  static readonly MOUSE_DOWN: string;
  static readonly MOUSE_UP: string;
  static readonly RELEASE_OUTSIDE: string;
  static readonly MOUSE_MOVE: string;
  readonly stageX: number;
  readonly stageY: number;
  readonly localX: number;
  readonly localY: number;
  readonly buttonDown: boolean;
}
export declare const GraphicsPathCommand: {
  readonly NO_OP: 0;
  readonly MOVE_TO: 1;
  readonly LINE_TO: 2;
  readonly CURVE_TO: 3;
  readonly WIDE_MOVE_TO: 4;
  readonly WIDE_LINE_TO: 5;
  readonly CUBIC_CURVE_TO: 6;
};
export declare const GraphicsPathWinding: {
  readonly EVEN_ODD: "evenOdd";
  readonly NON_ZERO: "nonZero";
};
export declare class Graphics {
  drawPath(
    commands: readonly number[],
    data: readonly number[],
    winding?: "evenOdd" | "nonZero",
  ): void;
  clear(): void;
  beginFill(color: number, alpha?: number): void;
  beginGradientFill(
    type: "linear" | "radial",
    colors: number[],
    alphas: number[],
    ratios: number[],
    matrix?: Matrix | null,
    spread?: "pad",
    interpolation?: "rgb",
    focus?: number,
  ): void;
  endFill(): void;
  lineStyle(thickness?: number, color?: number, alpha?: number): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  curveTo(cx: number, cy: number, x: number, y: number): void;
  cubicCurveTo(
    a: number,
    b: number,
    c: number,
    d: number,
    x: number,
    y: number,
  ): void;
  drawRect(x: number, y: number, width: number, height: number): void;
  drawRoundRect(
    x: number,
    y: number,
    width: number,
    height: number,
    ellipseWidth: number,
    ellipseHeight?: number,
  ): void;
  drawCircle(x: number, y: number, radius: number): void;
  drawEllipse(x: number, y: number, width: number, height: number): void;
}
export declare class Point {
  constructor(x?: number, y?: number);
  x: number;
  y: number;
  readonly length: number;
  static distance(a: Point, b: Point): number;
  static interpolate(a: Point, b: Point, f: number): Point;
  static polar(length: number, angle: number): Point;
  setTo(x: number, y: number): void;
  copyFrom(p: Point): void;
  offset(dx: number, dy: number): void;
  equals(p: Point): boolean;
  normalize(thickness: number): void;
  toString(): string;
  clone(): Point;
  add(p: Point): Point;
  subtract(p: Point): Point;
}
export declare class TimerEvent extends Event {
  static readonly TIMER: string;
  static readonly TIMER_COMPLETE: string;
}
export declare class EventDispatcher {
  addEventListener(
    type: string,
    fn: (event: Event) => void,
    capture?: boolean,
    priority?: number,
  ): void;
  removeEventListener(
    type: string,
    fn: (event: Event) => void,
    capture?: boolean,
  ): void;
  hasEventListener(type: string): boolean;
  willTrigger(type: string): boolean;
  dispatchEvent(event: Event): boolean;
}
export declare const BlendMode: Readonly<Record<string, string>>;
export declare class DisplayObject extends EventDispatcher {
  localToGlobal(p: Point): Point;
  globalToLocal(p: Point): Point;
  hitTestPoint(x: number, y: number, shapeFlag?: boolean): boolean;
  readonly mouseX: number;
  readonly mouseY: number;
  accessibilityProperties: {
    name: string;
    description: string;
    silent: boolean;
    forceSimple: boolean;
  } | null;
  doubleClickEnabled: boolean;
  blendMode: string;
  mask: DisplayObject | null;
  readonly parent: DisplayObjectContainer | null;
  readonly root: DisplayObject;
  readonly stage:
    | (Clip & { readonly stageWidth: number; readonly stageHeight: number })
    | null;
  name: string;
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  alpha: number;
  rotation: number;
  visible: boolean;
}
export declare class InteractiveObject extends DisplayObject {
  tabEnabled: boolean;
  tabIndex: number;
  mouseEnabled: boolean;
}
export declare class DisplayObjectContainer extends InteractiveObject {
  tabChildren: boolean;
  mouseChildren: boolean;
  getObjectsUnderPoint(point: Point): DisplayObject[];
  areInaccessibleObjectsUnderPoint(point: Point): boolean;
  readonly numChildren: number;
  addChild(child: DisplayObject): DisplayObject;
  addChildAt(child: DisplayObject, index: number): DisplayObject;
  getChildAt(index: number): DisplayObject;
  getChildByName(name: string): DisplayObject | null;
  getChildIndex(child: DisplayObject): number;
  contains(child: DisplayObject): boolean;
  removeChildren(beginIndex?: number, endIndex?: number): void;
  removeChild(child: DisplayObject): DisplayObject;
  removeChildAt(index: number): DisplayObject;
  swapChildren(a: DisplayObject, b: DisplayObject): void;
  swapChildrenAt(a: number, b: number): void;
  setChildIndex(child: DisplayObject, index: number): void;
}
export declare class SimpleButton extends InteractiveObject {
  constructor(
    upState?: DisplayObject | null,
    overState?: DisplayObject | null,
    downState?: DisplayObject | null,
    hitTestState?: DisplayObject | null,
  );
  upState: DisplayObject | null;
  overState: DisplayObject | null;
  downState: DisplayObject | null;
  hitTestState: DisplayObject | null;
  enabled: boolean;
  useHandCursor: boolean;
}
export declare class Shape extends DisplayObject {
  readonly graphics: Graphics;
}
export declare class Sprite extends DisplayObjectContainer {
  buttonMode: boolean;
  useHandCursor: boolean;
  hitArea: Sprite | null;
  readonly dropTarget: DisplayObject | null;
  startDrag(lockCenter?: boolean, bounds?: Rectangle | null): void;
  stopDrag(): void;
  readonly graphics: Graphics;
}
export function extendingWidth(
  def: {
    field: string;
    size?: number;
    weight?: string;
    font?: string;
    mode?: string;
    spacing?: number;
  },
  text: string,
): number;
export interface Scene {
  name: string;
  start: number;
  numFrames: number;
  labels: { name: string; frame: number }[];
}
export function frameLabels(def: object): Record<string, number>;
export function sceneList(def: object): Scene[];
export interface Clip extends Sprite {
  readonly scenes: Scene[];
  readonly currentScene: Scene;
  nextScene(): void;
  prevScene(): void;
  enabled: boolean;
  useHandCursor: boolean;
  readonly isPlaying: boolean;
  readonly currentLabel: string | null;
  readonly currentFrameLabel: string | null;
  readonly currentLabels: { name: string; frame: number }[];
  readonly framesLoaded: number;
  prevFrame(): void;
  nextFrame(): void;
  readonly currentFrame: number;
  readonly totalFrames: number;
  stop(): void;
  play(): void;
  gotoAndStop(frame: string | number, scene?: string): void;
  gotoAndPlay(frame: string | number, scene?: string): void;
}
export interface Player {
  readonly root: Clip;
  play(): void;
  pause(): void;
  resume(): void;
  step(): void;
  resize(): void;
  redraw(): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}
export function sliceRegions(clip: {
  def: { w?: number; h?: number; left?: number; top?: number };
  placement: Placement;
  scaleX: number;
  scaleY: number;
}): Array<{
  x: number; y: number; width: number; height: number;
  a: number; d: number; e: number; f: number;
}> | null;
export function placementMatrix(
  v: Pick<DisplayObject, "x" | "y" | "rotation" | "scaleX" | "scaleY"> & Shears,
  p: { pivotX?: number; pivotY?: number } & Shears,
): DOMMatrix;
export function bitmapSize(
  source: string | ArrayBuffer | ArrayBufferView,
): [number, number];
export function projectBitmaps(
  symbols: Record<string, { bitmap?: string; video?: string[] }>,
  assets?: Record<string, { mime: string; data: string }>,
): Set<string>;
export function decodeBitmap(encoded: string): Promise<ImageBitmap>;
type TimelineCue = number | { id: string; layer?: string; guide?: boolean };
type SoundFrames<T> = Record<number, T | T[]>;
export function cueTracks<T extends TimelineCue>(
  cues: SoundFrames<T>,
): Map<string, Record<number, T>>;
export function publishedCues<T extends TimelineCue>(
  def: {
    children?: { guide?: boolean; name?: string }[];
    cues: SoundFrames<T>;
  },
  omitted?: Set<string>,
): SoundFrames<T>;
export function connectCue(
  source: AudioBufferSourceNode,
  output: AudioNode,
  cue: {
    start: number;
    end: number;
    volume: number;
    plays: number;
    loop?: boolean;
    pan?: number;
    envelope?: [number, number, number][];
  },
  when: number,
  offset: number,
): void;
export function createPlayer(options: {
  images?: Map<string, ImageBitmap>;
  container: HTMLElement;
  project: { scene: object; link: Function };
  autoplay?: boolean;
  /** Reuse paths across frames only if artwork geometry stays immutable. */
  staticArtwork?: boolean;
}): Promise<Player>;
export declare const MovieClip: { new (): Clip };
export declare const GradientType: Readonly<{
  LINEAR: "linear";
  RADIAL: "radial";
}>;
export declare class Matrix {
  constructor(
    a?: number,
    b?: number,
    c?: number,
    d?: number,
    tx?: number,
    ty?: number,
  );
  a: number;
  b: number;
  c: number;
  d: number;
  tx: number;
  ty: number;
  setTo(
    a: number,
    b: number,
    c: number,
    d: number,
    tx: number,
    ty: number,
  ): void;
  identity(): void;
  clone(): Matrix;
  transformPoint(p: Point): Point;
  deltaTransformPoint(p: Point): Point;
  translate(x: number, y: number): void;
  concat(matrix: Matrix): void;
  scale(sx: number, sy: number): void;
  rotate(angle: number): void;
  invert(): void;
  createBox(
    sx: number,
    sy: number,
    rotation?: number,
    tx?: number,
    ty?: number,
  ): void;
  createGradientBox(
    width: number,
    height: number,
    rotation?: number,
    tx?: number,
    ty?: number,
  ): void;
}
export declare class Rectangle {
  constructor(x?: number, y?: number, width?: number, height?: number);
  x: number;
  y: number;
  width: number;
  height: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
  setTo(x: number, y: number, width: number, height: number): void;
  topLeft: Point;
  bottomRight: Point;
  size: Point;
  copyFrom(r: Rectangle): void;
  offsetPoint(p: Point): void;
  inflatePoint(p: Point): void;
  toString(): string;
  clone(): Rectangle;
  equals(other: Rectangle): boolean;
  isEmpty(): boolean;
  setEmpty(): void;
  contains(x: number, y: number): boolean;
  containsPoint(p: Point): boolean;
  containsRect(r: Rectangle): boolean;
  offset(dx: number, dy: number): void;
  inflate(dx: number, dy: number): void;
  intersection(r: Rectangle): Rectangle;
  intersects(r: Rectangle): boolean;
  union(r: Rectangle): Rectangle;
}
export interface TextClip extends Clip {
  text: string;
  readonly length: number;
  appendText(text: string): void;
}
export interface InputClip extends TextClip {
  readonly selectionBeginIndex: number;
  readonly selectionEndIndex: number;
  readonly caretIndex: number;
  setSelection(start: number, end: number): void;
  replaceSelectedText(value: string): void;
}
export type Easing =
  "linear" | "in" | "out" | "smooth" | [number, number, number, number, ...number[]];
export type Channel = "x" | "y" | "rotation" | "alpha" | "scaleX" | "scaleY";
export type Transform = Pick<DisplayObject, Channel>;
export type SlideAxis = "x" | "y" | "elbowX" | "elbowY" | "wristX" | "wristY";
export function limitSlide(limits: [] | [number, number] | undefined, value: number): number;
export interface JointPose {
  elbowX?: number;
  elbowY?: number;
  wristX?: number;
  wristY?: number;
  fk?: boolean;
  shoulder?: number;
  flex?: number;
  wrist?: number;
}
export interface InstanceColor {
  mode: "none" | "alpha" | "brightness" | "tint" | "advanced";
  amount?: number;
  color?: string;
  /** RGBA multipliers as percentages, then additive offsets in byte units. */
  values: [number, number, number, number, number, number, number, number];
}
interface PlaneTransform extends Shears {
  tiltX?: number;
  tiltY?: number;
  depth?: number;
}
interface Shears {
  shearX?: number;
  shearY?: number;
}
export interface Keyframe extends Partial<Transform>, JointPose, PlaneTransform {
  spin?: { direction: "cw" | "ccw" | "nearest" | "none"; turns: number };
  colorEffect?: InstanceColor;
  channels?: (Channel | keyof PlaneTransform)[];
  split?: boolean;
  visible?: boolean;
  tween?: boolean;
  rove?: boolean;
  ease?: Easing;
  curves?: Partial<Record<Channel | keyof PlaneTransform, Easing | "">>;
  bendX?: number;
  bendY?: number;
  hints?: [number | null, number | null][];
  shapeBlend?: "angular" | "distributive";
  shape?: {
    kind?: string;
    fill: string;
    points: [number, number][];
    hole?: number;
    style?: {
      gradient: "" | "linear" | "radial";
      angle: number;
      endColor: string;
      outline: number;
      lineColor: string;
    };
  };
}
export interface Placement extends Partial<Transform>, JointPose, PlaneTransform {
  frameMarkers?: Record<number, {type: "comment" | "anchor"; text: string}>;
  colorEffect?: InstanceColor;
  scale9?: [number, number, number, number];
  erasures?: Array<{
    part: "fills" | "lines" | "normal";
    polygons: [number, number][][];
  }>;
  transformPoint?: [number, number];
  accessibleName?: string;
  description?: string;
  tabIndex?: number;
  tabEnabled?: boolean;
  tabChildren?: boolean;
  decorative?: boolean;
  hideChildren?: boolean;
  guide?: boolean;
  perspective?: { x: number; y: number; distance: number; global: boolean };
  motionGuide?: string;
  orientPath?: boolean;
  reversePath?: boolean;
  followWidth?: boolean;
  followColor?: boolean;
  guideWidths?: [number, number][];
  guideColors?: [number, number, number, number, number][];
  player?: { skin: "light" | "dark" | "hidden"; start: "once" | "paused" | "loop" };
  videoTrim?: [number, number];
  videoCues?: { frame: number; name: string; parameters: Record<string, unknown> }[];
  rovingPath?: boolean;
  rovingSpans?: { first: number; last: number; path: [number, number, number][] }[];
  motionPath?: [number, number, number][];
  hidden?: boolean;
  locked?: boolean;
  name?: string;
  symbol?: string;
  pivotX?: number;
  pivotY?: number;
  keys?: Record<number, Keyframe>;
  show?: [number, number];
  track?: [Channel, number, number, number, number, "quad" | "linear"];
  start?: number;
  sync?: "single" | "loop" | "once";
  drawings?: Record<number, number>;
  syncOffsets?: Record<number, number>;
  ik?: {
    a: number;
    b: number;
    lower: string;
    hand?: string;
    c?: number;
    translation?: Partial<Record<SlideAxis, [] | [number, number]>>;
    spring?: { enabled: boolean; strength: number; damping: number };
    wristLimits?: [number, number];
    target: string;
    reverse?: boolean;
    skin?: {
      source: string;
      color: string;
      width: number;
      tip: number;
      softness: number;
      bindings?: Record<number, (0 | 1 | 2)[]>;
    };
    shoulderLimits?: [number, number];
    elbowLimits?: [number, number];
    upperOffset?: number;
    lowerOffset?: number;
  };
}
export function rotationDistance(delta: number, spin: NonNullable<Keyframe["spin"]>): number;
export function pose(p: Placement, frame: number): Transform & Keyframe;
export function graphicElapsed(p: Placement, frame: number): number;
export function graphicFrame(
  p: Placement,
  frame: number,
  total: number,
): number;
export function solveBones(
  children: Array<Transform & { name: string; placement: Placement }>,
  frame?: number,
  fps?: number,
): void;
export function contour(
  kind: "rect" | "ellipse" | "diamond",
): [number, number][];
export function easeAt(mode: Easing, t: number): number;
export function shapePolygons(
  shape: NonNullable<Keyframe["shape"]>,
  d: { w: number; h: number },
): [number, number][][];
export function gradientAxis(d: {
  w: number;
  h: number;
  angle?: number;
  gradient?: string;
  gradientAxis?: [number, number][];
}): [number, number][];
export function probeArtwork(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  def: object,
  placement: Placement,
  part: "fills" | "lines" | "normal",
): void;
export function brushBoundary(clip: {
  art: readonly (readonly unknown[])[];
  matrix: [number, number, number, number, number, number];
}): Path2D;
export function paintPath(polys: [number, number][][]): Path2D;
export function draw(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  shape: readonly unknown[],
  paint?: CanvasGradient,
): void;
export declare const Endian: {
  readonly BIG_ENDIAN: "bigEndian";
  readonly LITTLE_ENDIAN: "littleEndian";
};
export declare class EOFError extends Error {
  constructor(message?: string, id?: number);
  readonly errorID: number;
}
export declare class ByteArray {
  [index: number]: number;
  endian: string;
  length: number;
  position: number;
  readonly bytesAvailable: number;
  clear(): void;
  readBytes(bytes: ByteArray, offset?: number, length?: number): void;
  writeBytes(bytes: ByteArray, offset?: number, length?: number): void;
  writeUTF(value: string): void;
  writeUTFBytes(value: string): void;
  readUTF(): string;
  readUTFBytes(length: number): string;
  toString(): string;
  readBoolean(): boolean;
  writeBoolean(value: boolean): void;
  readByte(): number;
  writeByte(value: number): void;
  readUnsignedByte(): number;
  readShort(): number;
  writeShort(value: number): void;
  readUnsignedShort(): number;
  readInt(): number;
  writeInt(value: number): void;
  readUnsignedInt(): number;
  writeUnsignedInt(value: number): void;
  readFloat(): number;
  writeFloat(value: number): void;
  readDouble(): number;
  writeDouble(value: number): void;
}
