import { OrthographicCamera, PerspectiveCamera, type Object3D } from 'three';
import { VIEW } from '../config';
import type { Quad } from './common';

/**
 * Converts poster coordinates (U, from the top-left corner) into the two cameras:
 * a perspective one for the world and a pixel-exact one for text and sprites.
 */
export class View {
  /** Device pixels. */
  width = 1; height = 1; dpr = 1;
  world = new PerspectiveCamera(VIEW.fov, 1, 1, 1000);
  flat = new OrthographicCamera(0, 1, 0, -1, -10, 10);

  resize(cssW: number, cssH: number, dpr: number) {
    this.dpr = dpr;
    this.width = Math.max(1, Math.round(cssW * dpr));
    this.height = Math.max(1, Math.round(cssH * dpr));
    this.world.aspect = this.width / this.height;
    this.world.updateProjectionMatrix();
    this.flat.right = this.width;
    this.flat.bottom = -this.height;
    this.flat.updateProjectionMatrix();
  }
  /** Device pixels per grid unit. */
  get u() { return this.height / VIEW.gridRows; }
  /** Screen width in U: 64 at 16:9. */
  get cols() { return this.width / this.u; }
  /** Tile size in device pixels, a multiple of 7 so glyph pixels stay square. */
  cell(units: number) { return Math.max(7, Math.round((units * this.u) / 7) * 7); }

  /** World units per device pixel at a depth. */
  private scaleAt(depth: number) { return (2 * depth * Math.tan((VIEW.fov * Math.PI) / 360)) / this.height; }

  /** Put an object at a poster position and depth. Returns world units per U there. */
  place(o: Object3D, x: number, y: number, depth: number) {
    const s = this.scaleAt(depth);
    o.position.set((Math.round(x * this.u) - this.width / 2) * s, (this.height / 2 - Math.round(y * this.u)) * s, -depth);
    return s * this.u;
  }
  /** Same, for a camera-facing quad; w and h are in device pixels. */
  placeQuad(q: Quad, x: number, y: number, w: number, h: number, depth: number) {
    const s = this.scaleAt(depth);
    // Even sizes keep the quad centre on a pixel corner, so tiles stay crisp.
    const W = Math.ceil(w / 2) * 2, H = Math.ceil(h / 2) * 2;
    this.place(q, x, y, depth);
    q.scale.set(W * s, H * s, 1);
    q.material.uniforms.uSize.value.set(W, H);
  }
  /** Pixel-exact quad for the flat camera; the centre is given in device pixels. */
  placeFlat(q: Quad, px: number, py: number, w: number, h: number) {
    const W = Math.ceil(w / 2) * 2, H = Math.ceil(h / 2) * 2;
    q.position.set(Math.round(px), -Math.round(py), 0);
    q.scale.set(W, H, 1);
    q.material.uniforms.uSize.value.set(W, H);
  }
}
