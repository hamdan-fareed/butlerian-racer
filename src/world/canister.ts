import { Vector3, type Quaternion, type WebGLRenderer } from 'three';
import { COLORS, COURSE } from '../config';
import { quad, rgb } from '../gfx/common';
import type { Item } from '../game/course';
import { newFrame, type Track } from '../game/track';
import type { Race } from '../game/race';
import { pullIn, takenSize } from './effects';
import { ShipSprite } from './ship';
import { buildCanister, buildPatch } from './shipModel';

/** Sized so its pixels match the ship's. */
const W = 44, H = 60, HALF = 2.45;
/** World size of one model unit. Smaller than the ship: about 2.1 track units tall. */
const SIZE = 0.42;

/** A pickup drawn like the ships, turning above a lit ring on the road: nitro canister, or repair for Endless. */
export class Canister {
  readonly sprite;
  readonly ring = quad(/* glsl */ `
uniform vec3 uA; uniform float uT;
void main(){
  vec2 g=floor(vPx/4.)+.5; float r=length(g*4./uSize)*2., chk=mod(g.x+g.y,2.);
  float a=step(abs(r-.86),.09);                                    // rim
  float wave=fract(uT*.9); a=max(a,step(abs(r-wave*.8),.06)*chk*(1.-wave));
  a=max(a,step(r,.8)*chk*.28);
  if(a<.02) discard;
  gl_FragColor=vec4(mix(uA,vec3(1.),step(.77,r)*.35),a);
}`, { uA: { value: rgb(COLORS.cyan) }, uT: { value: 0 } }, 14);
  private f = newFrame(); private p = new Vector3();

  constructor(private kind: 'cell' | 'repair' = 'cell') {
    const patch = kind === 'repair';
    this.sprite = new ShipSprite(22, { w: W, h: H, tilt: patch ? 2 : 5, model: patch ? buildPatch() : buildCanister(), half: HALF,
      ...(patch && { hull: ['#3E6B00', '#5E9A0A', '#86C92C', '#B0F960', '#E4FFC2'], outline: '#14240A' }) });
    if (patch) this.ring.material.uniforms.uA.value.set(COLORS.lime);
    for (const m of [this.sprite.quad, this.ring]) m.material.depthTest = true;
    this.sprite.quad.material.depthWrite = true;
  }

  update(r: WebGLRenderer, track: Track, items: Item[], race: Race, s: number, origin: Vector3, facing: Quaternion, t: number) {
    // Cells are far enough apart that only one is ever in view.
    const far = COURSE.view * 0.8, c = items.find((i) => i.kind === this.kind && !(i.used & 1) && i.s > s - 8 && i.s < s + far);
    this.sprite.quad.visible = this.ring.visible = !!c;
    if (!c) return;
    const f = track.at(c.s, this.f, origin), grow = Math.min(1, (s + far - c.s) / 25) * takenSize(c, race.clock);
    if (grow <= 0) { this.sprite.quad.visible = this.ring.visible = false; return; }
    this.sprite.pose(r, this.kind === 'cell' ? Math.PI / 2 - 0.22 : 0, (t * 2.2) % (Math.PI * 2), 0);
    this.p.copy(f.pos).addScaledVector(f.right, c.x);
    this.ring.position.copy(this.p).addScaledVector(f.up, 0.05);
    this.ring.up.copy(f.fwd);
    this.ring.lookAt(this.ring.position.clone().add(f.up));
    this.ring.scale.setScalar(2 * grow);
    this.ring.material.uniforms.uSize.value.set(128, 128);
    this.ring.material.uniforms.uT.value = t;
    this.p.addScaledVector(f.up, (1.5 + Math.sin(t * 2.6) * 0.1) * grow);
    pullIn(this.p, c, race, track, origin);
    this.sprite.stand(this.p, facing, 1, ((HALF * 2) / W) * SIZE * grow);
  }
}
