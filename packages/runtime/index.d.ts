export interface Clip {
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
