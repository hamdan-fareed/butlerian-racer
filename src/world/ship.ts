import {
  DoubleSide, Mesh, NearestFilter, NoBlending, OrthographicCamera, Scene, ShaderMaterial,
  Vector2, WebGLRenderTarget, type BufferGeometry, type Quaternion, type Vector3, type WebGLRenderer,
} from 'three';
import { STYLE, type RivalLook } from '../config';
import { quad, rgb } from '../gfx/common';
import type { View } from '../gfx/view';
import { buildMeridian, HULLS } from './shipModel';

export interface SpriteOptions {
  /** Size in its own pixels. */
  w?: number; h?: number;
  /** How far above the model the sprite camera sits. */
  tilt?: number;
  model?: BufferGeometry;
  /** Half the width of what the camera sees, in model units. */
  half?: number;
  /** Five hull shades, dark to light, and the outline. */
  hull?: string[]; outline?: string;
}

/** Dark to light, five shades per paint slot: hull, frame, trim, burn, glass, glow. */
const RAMPS = [
  ['#0A1A5C', '#122C8E', '#1A44BE', '#2A62E2', '#6C9DFA'],
  ['#1A2130', '#2D3749', '#4A576E', '#73829B', '#A9B6C9'],
  ['#66758F', '#93A3BC', '#C3CEDF', '#E6ECF5', '#FFFFFF'],
  ['#F08A00', '#FFB300', '#FCDC00', '#FFF08A', '#FFFFFF'],
  ['#050914', '#0A122A', '#121F45', '#1E3570', '#7FB4E8'],
  ['#2B8FD8', '#44C4EE', '#7BE6F6', '#C4F8FC', '#FFFFFF'],
];
const OUTLINE = '#07103A';

const cache = new Map<string, BufferGeometry>();
const built = (shape: RivalLook['shape']) => cache.get(shape) ?? cache.set(shape, HULLS[shape]()).get(shape)!;

/** A 3D ship drawn into a tiny buffer, so it turns properly but stays a pixel sprite. */
export class ShipSprite {
  private target: WebGLRenderTarget;
  private scene = new Scene();
  private camera: OrthographicCamera;
  private model: Mesh;
  private lastFrame = NaN;
  readonly quad;

  private W: number; private H: number;

  constructor(order: number, { w: W = 128, h: H = 104, tilt = 9.5, model = buildMeridian(), half = 5.5, hull = RAMPS[0], outline = OUTLINE }: SpriteOptions = {}) {
    this.W = W; this.H = H;
    this.target = new WebGLRenderTarget(W, H, { minFilter: NearestFilter, magFilter: NearestFilter });
    this.camera = new OrthographicCamera(-half, half, (half * H) / W, (-half * H) / W, 0.1, 50);
    this.model = new Mesh(model, new ShaderMaterial({
      side: DoubleSide, blending: NoBlending,
      vertexShader: /* glsl */ `
attribute vec2 info; varying vec3 vN; varying vec3 vP; flat varying vec2 vI;
void main(){ vN=mat3(modelMatrix)*normal; vP=position; vI=info; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: /* glsl */ `
varying vec3 vN; varying vec3 vP; flat varying vec2 vI; uniform vec3 uRamp[30];
void main(){
  vec3 n=normalize(vN);
  float key=max(dot(n,normalize(vec3(-.35,.9,.2))),0.);
  float fill=max(dot(n,normalize(vec3(-.7,.0,.7))),0.);
  float l=.15+pow(key,1.5)*3.7+fill*.9+vP.y*.3-vP.z*.09;
  if(vI.x>2.5&&vI.x<3.5) l=2.+step(3.9,vP.z)*-1.;
  // Glow ignores the light: hottest in the middle, in bands that climb as the model turns.
  if(vI.x>4.5) l=3.6-abs(vP.z)*1.5+.5*sin(vP.z*7.);
  l=clamp(l,0.,4.);
  // Checkerboard dither between neighbouring shades.
  float s=floor(l), f=fract(l), chk=mod(floor(gl_FragCoord.x)+floor(gl_FragCoord.y),2.);
  s+=f>.6?1.:f>.42?chk:0.;
  int i=int(vI.x+.5)*5+int(min(s,4.));
  gl_FragColor=vec4(uRamp[i],(vI.y+1.)/40.);     // alpha carries the part number
}`,
      uniforms: { uRamp: { value: [hull, ...RAMPS.slice(1)].flat().map(rgb) } },
    }));
    this.scene.add(this.model);
    this.camera.position.set(0, tilt, 14);
    this.camera.lookAt(0, 0.35, 0);

    this.quad = quad(/* glsl */ `
uniform sampler2D uMap; uniform float uPixel; uniform vec2 uRes; uniform vec3 uOutline; uniform float uDark,uGhost;
vec4 at(ivec2 p){ return (p.x<0||p.y<0||p.x>=int(uRes.x)||p.y>=int(uRes.y))?vec4(0.):texelFetch(uMap,p,0); }
vec4 cell(ivec2 p){
  vec4 c=at(p), n=at(p+ivec2(0,1)), s=at(p-ivec2(0,1)), e=at(p+ivec2(1,0)), w=at(p-ivec2(1,0));
  if(c.a<.01){
    return vec4(uOutline,step(.01,max(max(n.a,s.a),max(e.a,w.a))));
  }
  // Seams where one part meets another.
  float seam=step(.012,c.a-s.a)*step(.01,s.a)+step(.012,c.a-e.a)*step(.01,e.a);
  return vec4(mix(c.rgb,uOutline,min(seam,1.)*.62),1.);
}
void main(){
  vec2 q=(vPx+uSize*.5)/uPixel; float wide=fwidth(q.x);
  vec4 c;
  if(wide<1.05) c=cell(ivec2(floor(q)));
  else {
    // Far away several sprite pixels share one screen pixel: average them, or they would shimmer.
    c=vec4(0.);
    for(int i=0;i<9;i++){ vec4 k=cell(ivec2(floor(q+(vec2(i%3,i/3)-1.)*wide*.33))); c+=vec4(k.rgb*k.a,k.a); }
    c=vec4(c.rgb/max(c.a,.001),c.a/9.);
  }
  // A ghost is every other pixel, and pale.
  if(uGhost>.5){ c.rgb=mix(c.rgb,vec3(.86,.93,1.),.7); if(wide<1.05){ if(mod(floor(q.x)+floor(q.y),2.)<.5) discard; } else c.a*=.5; }
  if(c.a<.02) discard;
  gl_FragColor=vec4(mix(c.rgb,vec3(.19,.19,.21),uDark),c.a);
}`, {
      uMap: { value: this.target.texture }, uPixel: { value: 1 }, uRes: { value: new Vector2(W, H) }, uOutline: { value: rgb(outline) }, uDark: { value: 0 }, uGhost: { value: 0 },
    }, order);
  }

  /** Become another ship. */
  dress(look: RivalLook) {
    this.model.geometry = built(look.shape);
    const ramp = (this.model.material as ShaderMaterial).uniforms.uRamp.value;
    look.hull.forEach((c, i) => ramp[i].set(c));
    this.quad.material.uniforms.uOutline.value.set(look.outline);
    this.lastFrame = NaN;
  }
  /** 1: only its outline shape, in one dark grey. */
  set dark(k: number) { this.quad.material.uniforms.uDark.value = k; }

  set ghost(on: boolean) { this.quad.material.uniforms.uGhost.value = +on; }

  /** Centre of the sprite, U. pixel: size of one of its pixels, U. */
  place(v: View, x: number, y: number, pixel = STYLE.shipPixel) {
    const k = Math.max(1, Math.round(pixel * v.u));
    this.quad.material.uniforms.uPixel.value = k;
    // Snap to whole sprite pixels.
    v.placeFlat(this.quad, x * v.u, Math.round((y * v.u) / k) * k, this.W * k, this.H * k);
  }

  /** Stand in the 3D world, facing the camera. unit: world size of one device pixel at that depth. */
  stand(at: Vector3, facing: Quaternion, k: number, unit: number) {
    const q = this.quad, w = this.W * k, h = this.H * k;
    q.position.copy(at); q.quaternion.copy(facing); q.scale.set(w * unit, h * unit, 1);
    q.material.uniforms.uPixel.value = k; q.material.uniforms.uSize.value.set(w, h);
  }

  /** Redraw the small buffer, a few times a second. */
  draw(r: WebGLRenderer, time: number, still: boolean) {
    const frame = still ? 0 : Math.floor(time * STYLE.shipFps);
    if (frame === this.lastFrame) return;
    this.lastFrame = frame;
    const t = frame / STYLE.shipFps;
    this.model.rotation.set(Math.sin(t * 1.1) * 0.03, 2.18 + Math.sin(t * 0.55) * 0.16, Math.sin(t * 0.8 + 1) * 0.05, 'YXZ');
    this.render(r);
  }

  /** Draw a given pose. Angles snap to steps, like the frames of a hand-made sprite sheet. */
  pose(r: WebGLRenderer, pitch: number, yaw: number, roll: number) {
    const q = (a: number, step: number) => Math.round(a / step);
    const key = q(pitch, 0.05) * 1e6 + q(yaw, 0.05) * 1e3 + q(roll, 0.06);
    if (key === this.lastFrame) return;
    this.lastFrame = key;
    this.model.rotation.set(q(pitch, 0.05) * 0.05, q(yaw, 0.05) * 0.05, q(roll, 0.06) * 0.06, 'YXZ');
    this.render(r);
  }

  private render(r: WebGLRenderer) {
    r.setRenderTarget(this.target);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(this.scene, this.camera);
    r.setRenderTarget(null);
  }
}
