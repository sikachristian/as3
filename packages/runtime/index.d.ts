export interface Clip {
  readonly parent: Clip | null;
  readonly root: Clip;
  readonly numChildren: number;
  readonly isPlaying: boolean;
  readonly currentLabel: string | null;
  readonly currentFrameLabel: string | null;
  readonly currentLabels: { name: string; frame: number }[];
  readonly framesLoaded: number;
  name: string;
  scaleX: number;
  scaleY: number;
  alpha: number;
  rotation: number;
  enabled: boolean;
  useHandCursor: boolean;
  visible: boolean;
  addChild(child: Clip): Clip;
  addChildAt(child: Clip, index: number): Clip;
  getChildAt(index: number): Clip;
  getChildByName(name: string): Clip | null;
  getChildIndex(child: Clip): number;
  contains(child: Clip): boolean;
  removeChild(child: Clip): Clip;
  removeChildAt(index: number): Clip;
  swapChildren(a: Clip, b: Clip): void;
  swapChildrenAt(a: number, b: number): void;
  setChildIndex(child: Clip, index: number): void;
  prevFrame(): void;
  nextFrame(): void;
  readonly currentFrame: number;
  readonly totalFrames: number;
  x: number;
  y: number;
  stop(): void;
  play(): void;
  gotoAndStop(frame: string | number): void;
  gotoAndPlay(frame: string | number): void;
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
export function createPlayer(options: {
  container: HTMLElement;
  project: { scene: object; link: Function };
  autoplay?: boolean;
}): Promise<Player>;
export declare const MovieClip: {new(): Clip};
