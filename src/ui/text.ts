import { CanvasTexture, DataTexture, Group, LinearFilter, NearestFilter, RedFormat, Vector2, type Texture } from 'three';
import { ENTER } from '../config';
import { clamp01, easeOut, quad, rgb, type Quad } from '../gfx/common';
import type { View } from '../gfx/view';

/** Jersey 10 is drawn on a grid of 3/56 em, so at this size one font pixel is one pixel. */
const NATIVE = 56 / 3;
const CAP = 10;

interface Bitmap { tex: Texture; w: number; advance: number }
const cache = new Map<string, Bitmap>();

/** Read a letter back as its true pixel bitmap, so it can be scaled by whole numbers. */
function bitmap(ch: string): Bitmap {
  const hit = cache.get(ch);
  if (hit) return hit;
  const S = 8, c = document.createElement('canvas');
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.font = `${NATIVE * S}px "Jersey 10"`;
  const advance = Math.round(x.measureText(ch).width / S);
  const w = Math.max(1, advance);
  c.width = w * S; c.height = CAP * S;
  x.font = `${NATIVE * S}px "Jersey 10"`;
  x.fillText(ch, 0, CAP * S);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  const out = new Uint8Array(w * CAP);
  for (let j = 0; j < CAP; j++) for (let i = 0; i < w; i++)
    out[j * w + i] = d[((j * S + S / 2) * c.width + i * S + S / 2) * 4 + 3] > 127 ? 255 : 0;
  const tex = new DataTexture(out, w, CAP, RedFormat);
  tex.unpackAlignment = 1; tex.minFilter = tex.magFilter = NearestFilter; tex.needsUpdate = true;
  const b = { tex, w, advance };
  cache.set(ch, b);
  return b;
}

/** One letter at whole-pixel scale, with its shadow. */
function letterQuad(ch: string, order: number) {
  const b = bitmap(ch);
  return quad(/* glsl */ `
uniform sampler2D uMap; uniform vec2 uRes; uniform float uK,uAlpha; uniform vec3 uLow,uTop;
float at(vec2 t){ return (t.x<0.||t.y<0.||t.x>=uRes.x||t.y>=uRes.y)?0.:texelFetch(uMap,ivec2(t),0).r; }
void main(){
  vec2 t=floor(vec2(vPx.x+uSize.x*.5,uSize.y*.5-vPx.y)/uK);
  float on=at(t), sh=at(t-vec2(1.));
  vec3 c=mix(uTop,uLow,smoothstep(.3,1.05,(uSize.y*.5-vPx.y)/uK/uRes.y));
  gl_FragColor=on>.5?vec4(c,uAlpha):vec4(.03,.02,.04,sh*.5*uAlpha);
}`, { uMap: { value: b.tex }, uRes: { value: new Vector2(b.w, CAP) }, uK: { value: 1 }, uAlpha: { value: 0 }, uLow: { value: rgb('#FFD3EE') }, uTop: { value: rgb('#fff') } }, order);
}

/** Headline: chunky pixel letters, white to pale pink, with a hard offset shadow. */
export class PixelText {
  readonly group = new Group();
  private letters: { q: Quad; x: number; w: number }[] = [];
  /** Width in font pixels. */
  readonly width: number;

  constructor(text: string, order: number) {
    let x = 0;
    for (const ch of text) {
      const b = bitmap(ch);
      const q = letterQuad(ch, order);
      this.group.add(q);
      this.letters.push({ q, x, w: b.w });
      x += b.advance;
    }
    this.width = x - 1;
  }
  /** Top-left in device pixels; k = device pixels per font pixel; t = seconds since entering. */
  place(v: View, left: number, top: number, k: number, t: number) {
    this.letters.forEach(({ q, x, w }, i) => {
      const p = clamp01((t - i * ENTER.letterStagger) / ENTER.letter);
      const drop = Math.round((1 - easeOut(p)) * 5) * k;
      const W = (w + 2) * k, H = (CAP + 2) * k;
      const W2 = Math.ceil(W / 2) * 2, H2 = Math.ceil(H / 2) * 2;
      q.material.uniforms.uK.value = k;
      q.material.uniforms.uAlpha.value = clamp01(p * 1.6);
      v.placeFlat(q, left + x * k + W2 / 2, top + drop + H2 / 2, W2, H2);
    });
  }
}

/** Small text in Nunito. Never the pixel font. */
export class Label {
  readonly quad: Quad;
  private canvas = document.createElement('canvas');
  private tex = new CanvasTexture(this.canvas);
  private key = '';
  private w = 1; private h = 1;

  constructor(private text: string, private weight: 600 | 700 | 800, private color: string, order: number) {
    this.tex.minFilter = this.tex.magFilter = LinearFilter;
    this.tex.generateMipmaps = false;
    this.tex.premultiplyAlpha = true;
    this.quad = quad(`uniform sampler2D uMap; uniform float uAlpha;
void main(){ vec4 c=texture2D(uMap,vPx/uSize+.5); gl_FragColor=vec4(c.rgb/max(c.a,.001),c.a*uAlpha); }`,
    { uMap: { value: this.tex }, uAlpha: { value: 0 } }, order);
  }
  private render(px: number) {
    const font = `${this.weight} ${px}px Nunito`;
    if (font === this.key) return;
    this.key = font;
    const x = this.canvas.getContext('2d')!;
    x.font = font;
    this.w = Math.ceil((x.measureText(this.text).width + 4) / 2) * 2;
    this.h = Math.ceil((px * 1.5) / 2) * 2;
    this.canvas.width = this.w; this.canvas.height = this.h;
    x.font = font; x.fillStyle = this.color; x.textBaseline = 'middle';
    x.fillText(this.text, 2, this.h / 2 + px * 0.04);
    this.tex.dispose();
    this.tex.needsUpdate = true;
  }
  get words() { return this.text; }
  /** Width as last placed, device pixels. */
  get wide() { return this.w - 4; }
  /** Change the words. */
  set(text: string) { if (text !== this.text) { this.text = text; this.key = ''; } return this; }
  /** Left edge and vertical middle in device pixels, or centred on x. */
  place(v: View, x: number, y: number, px: number, alpha: number, centred = false) {
    this.render(Math.round(px));
    this.quad.material.uniforms.uAlpha.value = alpha;
    v.placeFlat(this.quad, centred ? x : x - 2 + this.w / 2, y, this.w, this.h);
  }
}

/** A number or a few capitals that can change every frame, in the headline font. */
export class PixelNumber {
  readonly group = new Group();
  private slots: Quad[] = [];
  constructor(private digits: number, order: number) {
    for (let i = 0; i < digits; i++) {
      const q = letterQuad('0', order);
      this.slots.push(q); this.group.add(q);
    }
  }
  /** Red: something is about to go wrong. */
  set hot(on: boolean) { for (const q of this.slots) { q.material.uniforms.uTop.value.set(on ? '#FF7A78' : '#ffffff'); q.material.uniforms.uLow.value.set(on ? '#DB3A44' : '#FFD3EE'); } }
  /** Top-left in device pixels. Returns the width. */
  place(v: View, left: number, top: number, k: number, value: number | string, alpha = 1) {
    const s = (typeof value === 'string' ? value : String(Math.max(0, Math.floor(value)))).slice(-this.digits);
    let x = 0;
    this.slots.forEach((q, i) => {
      q.visible = i < s.length;
      if (!q.visible) return;
      const b = bitmap(s[i]), u = q.material.uniforms, W = Math.ceil(((b.w + 2) * k) / 2) * 2, H = Math.ceil(((CAP + 2) * k) / 2) * 2;
      u.uMap.value = b.tex; u.uRes.value.set(b.w, CAP); u.uK.value = k; u.uAlpha.value = alpha;
      v.placeFlat(q, left + x * k + W / 2, top + H / 2, W, H);
      x += b.advance;
    });
    return x * k;
  }
}
