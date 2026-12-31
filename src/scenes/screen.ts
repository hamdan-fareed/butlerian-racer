import type { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { View } from '../gfx/view';
import type { TileButton } from '../ui/button';

/** One layer of a frame. Without a camera it uses the pixel-exact flat one. `over` layers stay above a zone change. */
export interface Pass { scene: Scene; camera?: PerspectiveCamera; over?: boolean }
export interface Rect { left: number; top: number; width: number; height: number }

/** Something else that can be clicked, besides the main button. */
export interface Link { text: string; rect: Rect; act(): void }

export interface Screen {
  readonly passes: Pass[];
  readonly button: TileButton;
  readonly links?: Link[];
  key?(code: string): void;
  /** t: seconds since the screen appeared. Returns where the main button is, or null if there is none. */
  update(r: WebGLRenderer, v: View, t: number, dt: number, calm: boolean): Rect | null;
}
