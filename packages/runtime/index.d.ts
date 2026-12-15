export declare class Event {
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
  static readonly CLICK: string;
  static readonly MOUSE_DOWN: string;
  static readonly MOUSE_UP: string;
  static readonly MOUSE_MOVE: string;
  readonly stageX: number;
  readonly stageY: number;
  readonly localX: number;
  readonly localY: number;
  readonly buttonDown: boolean;
}
export declare class Graphics {
  clear(): void;
  beginFill(color: number, alpha?: number): void;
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
export declare class DisplayObjectContainer extends DisplayObject {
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
export declare class Shape extends DisplayObject {
  readonly graphics: Graphics;
}
export declare class Sprite extends DisplayObjectContainer {
  readonly graphics: Graphics;
}
export interface Scene {
  name: string;
  start: number;
  numFrames: number;
  labels: { name: string; frame: number }[];
}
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
  resize(): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}
export function placementMatrix(
  v: Pick<DisplayObject, "x" | "y" | "rotation" | "scaleX" | "scaleY">,
  p: { pivotX?: number; pivotY?: number },
): DOMMatrix;
export function decodeBitmap(encoded: string): Promise<ImageBitmap>;
export function createPlayer(options: {
  images?: Map<string, ImageBitmap>;
  container: HTMLElement;
  project: { scene: object; link: Function };
  autoplay?: boolean;
}): Promise<Player>;
export declare const MovieClip: { new (): Clip };
