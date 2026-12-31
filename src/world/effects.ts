import {
  BufferAttribute, BufferGeometry, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4,
  Mesh, PlaneGeometry, Vector3, type Quaternion,
} from 'three';
import { COLORS, COURSE, NITRO, TAKEN } from '../config';
import { GLSL, material, quad, rgb } from '../gfx/common';
import type { View } from '../gfx/view';
import { random } from '../game/random';
import { newFrame, type Track } from '../game/track';
import type { Item } from '../game/course';
import type { Race } from '../game/race';

/** Characters rushing past beside the track. Longer and denser the faster you go. */
export class Streaks {
  readonly mesh;
  private readonly count = 130;
  private seeds: { s: number; x: number; y: number; r: number }[] = [];
  private f = newFrame(); private m = new Matrix4(); private side = new Vector3(); private p = new Vector3();
  private rnd = random(5);
  private look: InstancedBufferAttribute;

  constructor() {
    const geo = new PlaneGeometry(1, 1);
    this.look = new InstancedBufferAttribute(new Float32Array(this.count * 3), 3).setUsage(DynamicDrawUsage);
    geo.setAttribute('aLook', this.look);
    const mat = material({
      vertexShader: `attribute vec3 aLook; varying vec2 vQ; flat varying vec3 vL;
void main(){ vQ=uv; vL=aLook; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }`,
      fragmentShader: GLSL + /* glsl */ `
varying vec2 vQ; flat varying vec3 vL; uniform vec3 uA,uB; uniform float uPower;
void main(){
  float n=max(vL.x,1.), cell=floor(vQ.y*n);              // 0 at the tail
  vec2 f=vec2(vQ.x,1.-fract(vQ.y*n));
  float t=(cell+.5)/n, h=hash(vec2(cell,vL.y*97.)+floor(uTime*9.));
  if(h>.35+t*.6) discard;
  int id=t>.8?0:t>.55?1:t>.3?2:t>.12?3:4;
  float a=mix(glyph(id,f),.35,smoothstep(.2,.7,max(fwidth(vQ.x),fwidth(vQ.y)*n)));
  gl_FragColor=vec4(mix(uA,uB,vL.y),a*uPower*vL.z*(.25+.75*t));
}`,
      uniforms: { uA: { value: rgb(COLORS.mint) }, uB: { value: rgb(COLORS.sky) }, uPower: { value: 1 } },
    });
    mat.depthTest = true;
    mat.side = 2;
    this.mesh = new InstancedMesh(geo, mat, this.count);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 40;
    for (let i = 0; i < this.count; i++) this.seeds.push({ ...this.spot(), s: this.rnd() * COURSE.view * 0.6 });
  }
  setColors(a: string, b: string) { this.mesh.material.uniforms.uA.value.set(a); this.mesh.material.uniforms.uB.value.set(b); }
  private spot() {
    const r = this.rnd, a = r() * Math.PI * 2, d = 12 + r() * 26;
    return { s: 0, x: Math.cos(a) * d, y: Math.sin(a) * d * 0.7 + 5, r: r() };
  }
  update(track: Track, s: number, origin: Vector3, eye: Vector3, rush: number, calm: boolean) {
    const f = this.f, e = this.m.elements, n = calm ? 30 : Math.round(this.count * (0.4 + 0.6 * rush));
    this.mesh.count = n;
    this.mesh.material.uniforms.uPower.value = 0.45 + 0.5 * rush;
    for (let i = 0; i < n; i++) {
      const q = this.seeds[i];
      if (q.s < s - 12) Object.assign(q, this.spot(), { s: s + COURSE.view * (0.35 + 0.35 * this.rnd()) });
      track.at(q.s, f, origin);
      const len = 3 + q.r * 5 + rush * 20, w = 0.42;
      const p = this.p.copy(f.pos).addScaledVector(f.right, q.x).addScaledVector(f.up, q.y);
      const side = this.side.copy(p).sub(eye).cross(f.fwd).normalize();
      e[0] = side.x * w; e[1] = side.y * w; e[2] = side.z * w; e[3] = 0;
      e[4] = f.fwd.x * -len; e[5] = f.fwd.y * -len; e[6] = f.fwd.z * -len; e[7] = 0;
      e[8] = e[9] = e[10] = e[11] = 0; e[12] = p.x; e[13] = p.y; e[14] = p.z; e[15] = 1;
      this.mesh.setMatrixAt(i, this.m);
      this.look.setXYZ(i, Math.round(len / w), q.r, Math.min(1, (s + COURSE.view * 0.7 - q.s) / 60));
    }
    this.mesh.instanceMatrix.needsUpdate = this.look.needsUpdate = true;
  }
}

const EXHAUST = '#FFA21F';
const TROWS = 40, MAX_ORBS = 160;
/** Exhaust: two streams of tiles and characters that follow where the ship has been. */
export class Trail {
  readonly mesh;
  private pos = new Float32Array(TROWS * 4 * 3); private info = new Float32Array(TROWS * 4 * 3);
  private past: { s: number; x: number; y: number }[] = [];
  private f = newFrame();

  constructor(color = EXHAUST) {
    const g = new BufferGeometry(), idx: number[] = [];
    g.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('info', new BufferAttribute(this.info, 3).setUsage(DynamicDrawUsage));
    for (let i = 0; i + 1 < TROWS; i++) for (const k of [0, 2]) { const a = i * 4 + k; idx.push(a, a + 1, a + 5, a, a + 5, a + 4); }
    g.setIndex(idx);
    const mat = material({
      vertexShader: 'attribute vec3 info; varying vec3 vI; void main(){ vI=info; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: GLSL + /* glsl */ `
varying vec3 vI; uniform float uLen,uBurn; uniform vec3 uHot,uMid,uCool;
void main(){
  const float C=.17;
  vec2 q=vec2(vI.x,vI.y)/C, g=floor(q), f=fract(q); f.y=1.-f.y;
  float t=vI.z/uLen, h=hash(mod(g,2048.)+floor(uTime*20.));
  float mid=1.-abs(vI.x)/.3;
  float d=t+(1.-mid)*.45+(h-.5)*.35;
  if(d>1.) discard;
  float a=1.; int id=-1;
  if(d>.34) id=d<.5?0:d<.66?1:d<.82?2:3; else if(d>.2&&mod(g.x+g.y,2.)>.5) id=0;
  if(id>=0) a=glyph(id,f);
  vec3 c=mix(mix(vec3(1.),uHot,smoothstep(0.,.2,d)),mix(uMid,uCool,uBurn),smoothstep(.2,.75,d));
  gl_FragColor=vec4(c,a*(1.-smoothstep(.75,1.,d)));
}`,
      uniforms: {
        uLen: { value: 3 }, uBurn: { value: 0 }, uHot: { value: rgb(COLORS.yellow) },
        uMid: { value: rgb(color) }, uCool: { value: rgb(COLORS.cyan) },
      },
    });
    mat.depthTest = true; mat.side = 2;
    this.mesh = new Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 28;
  }
  set color(c: string | undefined) { this.mesh.material.uniforms.uMid.value.set(c ?? EXHAUST); }
  update(track: Track, s: number, x: number, y: number, origin: Vector3, burn: number, back: number) {
    const past = this.past;
    if (past.length && s < past[past.length - 1].s) past.length = 0;
    past.push({ s, x, y });
    while (past.length > 2 && past[1].s < s - 16) past.shift();
    const f = this.f;
    let j = past.length - 1;
    for (let i = 0; i < TROWS; i++) {
      const at = s - back - (i / (TROWS - 1)) * 11;
      while (j > 0 && past[j - 1].s > at) j--;
      const b = past[j], a = past[Math.max(0, j - 1)], k = b.s > a.s ? Math.max(0, Math.min(1, (at - a.s) / (b.s - a.s))) : 0;
      const px = a.x + (b.x - a.x) * k, py = a.y + (b.y - a.y) * k;
      track.at(at, f, origin);
      for (let n = 0; n < 4; n++) {
        const cx = n < 2 ? -0.36 : 0.36, dx = n % 2 ? 0.3 : -0.3, o = (i * 4 + n) * 3, X = px + cx + dx;
        for (const [c, axis] of (['x', 'y', 'z'] as const).entries()) this.pos[o + c] = f.pos[axis] + f.right[axis] * X + f.up[axis] * (py + 0.72);
        this.info[o] = dx; this.info[o + 1] = at; this.info[o + 2] = s - back - at;
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = this.mesh.geometry.attributes.info.needsUpdate = true;
    const u = this.mesh.material.uniforms;
    u.uLen.value = 2.2 + burn * 10; u.uBurn.value = burn;
  }
}

/** The ship broken into tiles and characters: flies apart, then pulls itself back together. */
export class Burst {
  readonly mesh;
  constructor(color = '#2A62E2') {
    const N = 170, geo = new PlaneGeometry(1, 1), r = random(11), a = new Float32Array(N * 4);
    for (let i = 0; i < a.length; i++) a[i] = r();
    geo.setAttribute('aRnd', new InstancedBufferAttribute(a, 4));
    const mat = material({
      vertexShader: /* glsl */ `
attribute vec4 aRnd; uniform float uT,uSpan; varying vec2 vQ; flat varying vec4 vR;
void main(){
  vQ=uv; vR=aRnd;
  float out_=1.-pow(1.-clamp(uT/.42,0.,1.),3.), in_=smoothstep(.45+aRnd.w*.2,.95,uT);
  float an=aRnd.x*6.2832, rad=.6+aRnd.y*uSpan;
  vec3 far=vec3(cos(an)*rad*1.5,abs(sin(an))*rad*.9-.2,(aRnd.z-.65)*uSpan*1.6);
  vec3 home=vec3((aRnd.x-.5)*2.6,(aRnd.y-.5)*.8,0.);
  vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);
  p.xyz+=mix(home,home*.4+far,out_*(1.-in_));
  p.xy+=position.xy*(aRnd.w<.3?.42:.24);
  gl_Position=projectionMatrix*p;
}`,
      fragmentShader: GLSL + /* glsl */ `
varying vec2 vQ; flat varying vec4 vR; uniform float uT; uniform vec3 uA,uB,uC;
void main(){
  float h=hash(vR.xy*91.+floor(uTime*12.));
  // Solid tiles first, characters while adrift, tiles again as it locks together.
  bool tile=vR.z<mix(.75,.2,smoothstep(.05,.4,uT))+smoothstep(.75,.95,uT);
  float a=tile?1.:glyph(h>.66?0:h>.33?1:2,vec2(vQ.x,1.-vQ.y));
  vec3 c=vR.x<.5?uA:vR.x<.78?vec3(.92,.95,1.):uC;
  c=mix(c,uB,step(vR.y,.4)*(1.-smoothstep(.3,.6,uT)));
  gl_FragColor=vec4(c,a);
}`,
      uniforms: { uT: { value: 0 }, uSpan: { value: 5 }, uA: { value: rgb(color) }, uB: { value: rgb(COLORS.danger) }, uC: { value: rgb('#73829B') } },
    });
    mat.depthTest = true;
    this.mesh = new InstancedMesh(geo, mat, N);
    for (let i = 0; i < N; i++) this.mesh.setMatrixAt(i, new Matrix4());
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 45;
  }
  set color(c: string) { this.mesh.material.uniforms.uA.value.set(c); }
  /** t: 0 at impact, 1 when whole again. */
  update(at: Vector3, t: number) {
    this.mesh.visible = t >= 0;
    this.mesh.position.copy(at);
    this.mesh.material.uniforms.uT.value = t;
  }
}

/** Orbs and boost pads on the track. */
export class Pickups {
  readonly orbs: InstancedMesh; readonly pads: InstancedMesh;
  private lift = new InstancedBufferAttribute(new Float32Array(MAX_ORBS), 1).setUsage(DynamicDrawUsage);
  private f = newFrame(); private m = new Matrix4(); private p = new Vector3();
  constructor() {
    const orb = material({
      vertexShader: `attribute float aLift; varying vec2 vQ; varying float vF; void main(){ vQ=position.xy; vF=aLift; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }`,
      fragmentShader: GLSL + /* glsl */ `
varying vec2 vQ; varying float vF; uniform vec3 uTop,uMid,uLow;
vec3 body(vec2 p){ vec3 c=ramp3(uTop,uMid,uLow,clamp(length(p-vec2(-.45,1.))/2.,0.,1.));
  c=mix(c,vec3(.93,.97,1.),smoothstep(1.05,0.,length(p-vec2(.3,-.9)))*.85);
  return mix(c,vec3(.8,.72,1.),smoothstep(.7,1.,length(p))*.5); }
void main(){
  vec2 up=(vQ-vec2(0.,.25))*4., dn=(vQ+vec2(0.,.25))*4.;
  float w=fwidth(up.x), fall=clamp((1.-dn.y)*.5,0.,1.), soft=mix(.05,.5,fall);
  float a=vQ.y>0.?1.-smoothstep(1.-w,1.+w,length(up)):smoothstep(1.+soft*.3,1.-soft,length(dn))*mix(.6,.15,fall)*vF;
  if(a<.01) discard;
  gl_FragColor=vec4(vQ.y>0.?body(up):body(vec2(dn.x,-dn.y)),a);
}`,
      uniforms: { uTop: { value: rgb(COLORS.violet) }, uMid: { value: rgb('#4F86EE') }, uLow: { value: rgb('#8FD0FF') } },
    });
    const pad = material({
      vertexShader: `varying vec2 vQ; void main(){ vQ=position.xy+.5; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }`,
      fragmentShader: GLSL + /* glsl */ `
varying vec2 vQ; uniform vec3 uA;
void main(){
  // Pixel chevrons marching forwards.
  vec2 g=floor(vQ*vec2(11.,28.)); float k=abs(g.x-5.);
  float m=mod(g.y+k-floor(uTime*22.),7.);
  float on=step(m,2.5)*step(k,4.5);
  float edge=step(4.5,k)*step(.4,hash(vec2(g.y,sign(g.x-5.))));
  gl_FragColor=vec4(mix(uA*.28,mix(uA,vec3(1.),.25),max(on,edge*.6)),max(max(on,.72),edge*.8)*step(k,5.)*(k>4.5?edge:1.));
}`,
      uniforms: { uA: { value: rgb(COLORS.lime) } },
    });
    orb.depthTest = pad.depthTest = true; pad.side = 2;
    this.orbs = new InstancedMesh(new PlaneGeometry(1, 1), orb, MAX_ORBS);
    this.orbs.geometry.setAttribute('aLift', this.lift);
    this.pads = new InstancedMesh(new PlaneGeometry(1, 1), pad, 12);
    this.orbs.frustumCulled = this.pads.frustumCulled = false;
    this.orbs.renderOrder = 20; this.pads.renderOrder = 11;
  }
  update(track: Track, items: Item[], race: Race, s: number, origin: Vector3, facing: Quaternion) {
    let o = 0, d = 0;
    const one = this.p.clone();
    for (const i of items) {
      if (i.s < s - 10 || i.s > s + COURSE.view * 0.7) continue;
      const f = track.at(i.s, this.f, origin);
      if (i.kind === 'orb' && !(i.used & 1) && o < MAX_ORBS) {
        // The quad holds the orb above its own reflection, so its middle sits on the road.
        const size = 2.5 * Math.min(1, (s + COURSE.view * 0.7 - i.s) / 25) * takenSize(i, race.clock);
        if (size <= 0) continue;
        this.p.copy(f.pos).addScaledVector(f.right, i.x).addScaledVector(f.up, 0.12 + i.y);
        pullIn(this.p, i, race, track, origin);
        this.lift.setX(o, i.y > 0.2 ? 0 : 1); // no reflection in mid-air
        this.orbs.setMatrixAt(o++, this.m.compose(this.p, facing, one.set(size, size, 1)));
      } else if (i.kind === 'pad' && d < 12) {
        const e = this.m.elements, p = this.p.copy(f.pos).addScaledVector(f.right, i.x).addScaledVector(f.up, 0.04);
        const set = (c: number, a: Vector3, l: number) => { e[c] = a.x * l; e[c + 1] = a.y * l; e[c + 2] = a.z * l; e[c + 3] = 0; };
        set(0, f.right, 2.8); set(4, f.fwd, 7); set(8, f.up, 1);
        e[12] = p.x; e[13] = p.y; e[14] = p.z; e[15] = 1;
        this.pads.setMatrixAt(d++, this.m);
      }
    }
    this.orbs.count = o; this.pads.count = d;
    this.lift.needsUpdate = true;
    this.orbs.instanceMatrix.needsUpdate = this.pads.instanceMatrix.needsUpdate = true;
  }
}

/** How much of a pickup is left to see after a rival took it: 1 to 0, a moment of nothing, and back to 1. */
export function takenSize(i: Item, clock: number) {
  const t = clock - i.taken, { pull, gone, back } = TAKEN;
  return t < 0 ? 1 : t < pull ? 1 - t / pull : Math.min(1, Math.max(0, (t - pull - gone) / back));
}
const ship = newFrame();
/** While it is being taken, a pickup flies into the ship that took it. */
export function pullIn(p: Vector3, i: Item, race: Race, track: Track, origin: Vector3) {
  const k = (race.clock - i.taken) / TAKEN.pull;
  if (k < 0 || k >= 1 || race.racers[i.by].away) return;
  const v = race.racers[i.by].view, f = track.at(v.s, ship, origin);
  p.lerp(f.pos.addScaledVector(f.right, v.x).addScaledVector(f.up, v.y + 0.8), k);
}

/** Under nitro the edges of the picture break into tiles and characters streaming outwards. */
export function createRush() {
  const q = quad(/* glsl */ `
uniform float uCell,uPower; uniform vec3 uA,uB;
void main(){
  vec2 g=floor(vPx/uCell), f=fract(vPx/uCell); f.y=1.-f.y;
  vec2 c=(g+.5)*uCell/uSize*2.; c.y=(c.y+.16)*.92;
  float r=length(c*vec2(1.,.94)), an=atan(c.y,c.x);
  float ray=vnoise(vec2(an*9.+20.,3.))*.6+hash(vec2(floor(an*26.),5.))*.4;
  float flow=vnoise(vec2(an*14.+40.,log(max(r,.05))*7.-uTime*7.));
  float e=(r-1.5+uPower*.52)+(ray-.5)*.5+(flow-.5)*.62;   // >0: broken
  // Leave the numbers and the nitro bar readable.
  vec2 corner=vec2(vPx.x+uSize.x*.5,abs(vPx.y))/uSize.y;
  e-=smoothstep(.36,.22,corner.x)*.5;
  float h=hash(g+floor(uTime*15.)), chk=mod(g.x+g.y,2.);
  float a=0.; vec3 col=mix(uA,uB,ray);
  if(e>.42&&chk>.5) a=.92;
  else if(e>.3) a=glyph(h>.5?0:1,f);
  else if(e>.16) a=h<.6?glyph(h>.3?1:2,f)*.9:0.;
  else if(e>.04) a=h<.3?glyph(3,f)*.8:0.;
  gl_FragColor=vec4(col,a*min(1.,uPower*2.));
}`, { uCell: { value: 14 }, uPower: { value: 0 }, uA: { value: rgb(COLORS.sky) }, uB: { value: rgb(COLORS.mint) } }, 5);
  return {
    mesh: q,
    setColors(a: string, b: string) { q.material.uniforms.uA.value.set(a); q.material.uniforms.uB.value.set(b); },
    place(v: View, power: number) {
      q.visible = power > 0.02;
      q.material.uniforms.uCell.value = v.cell(0.55); q.material.uniforms.uPower.value = power;
      v.placeFlat(q, v.width / 2, v.height / 2, v.width, v.height);
    },
  };
}

/** Nitro as a pixel column with a crumbling top. */
export function createNitroBar() {
  const COLS = 5, ROWS = 24, HEAD = 5;
  const q = quad(/* glsl */ `
uniform float uCell,uLevel,uBurn,uFlash; uniform vec3 uLow,uHigh;
void main(){
  vec2 p=(vPx+uSize*.5)/uCell, g=floor(p), f=fract(p); f.y=1.-f.y;
  float top=uLevel*${ROWS}., h=hash(g+floor(uTime*(3.+uBurn*14.)));
  float jag=floor((hash(vec2(g.x,floor(uTime*(1.5+uBurn*9.))))-.35)*2.6);
  float e=g.y+1.-top-jag*step(.02,uLevel);
  vec3 c=mix(uLow,uHigh,g.y/${ROWS}.);
  c*=1.-.08*mod(g.x+g.y,2.);
  c=mix(c,vec3(1.),max(uFlash*.7,uBurn*step(-3.,e)*.45));
  float a=0.;
  if(e<=0.) a=1.;
  else if(uLevel>.02&&e<${HEAD}.&&h<.62-e*.12) { a=glyph(e<2.?(h>.3?0:1):h>.2?2:3,f); c=mix(uHigh,vec3(1.),.4); }
  // Empty space: one dot per row on the left edge, like a ruler.
  else if(g.x<.5&&g.y<${ROWS}.&&mod(g.y,4.)<.5) { a=glyph(4,f)*.6; c=vec3(1.); }
  gl_FragColor=vec4(c,a);
}`, {
    uCell: { value: 14 }, uLevel: { value: 0 }, uBurn: { value: 0 }, uFlash: { value: 0 },
    uLow: { value: rgb(COLORS.violet) }, uHigh: { value: rgb(COLORS.cyan) },
  }, 20);
  return {
    mesh: q,
    /** Left edge in device pixels, bottom likewise. */
    place(v: View, left: number, bottom: number, level: number, burning: boolean, flash: number) {
      const c = v.cell(0.45), u = q.material.uniforms, w = COLS * c, h = (ROWS + HEAD) * c;
      u.uCell.value = c; u.uLevel.value = level; u.uBurn.value = burning ? 1 : 0; u.uFlash.value = flash;
      q.material.uniforms.uHigh.value.set(level < NITRO.minimum && !burning ? COLORS.violet : COLORS.cyan);
      v.placeFlat(q, left + w / 2, bottom - h / 2, w + (w % 2), h + (h % 2));
      return w;
    },
  };
}

/** The orb as a small sign beside the count. */
export function createOrbIcon() {
  const q = quad(/* glsl */ `
uniform vec3 uTop,uMid,uLow;
void main(){
  vec2 p=vPx/(uSize.x*.5); float r=length(p);
  vec3 c=ramp3(uTop,uMid,uLow,clamp(length(p-vec2(-.45,1.))/2.,0.,1.));
  c=mix(c,vec3(.93,.97,1.),smoothstep(1.05,0.,length(p-vec2(.3,-.9)))*.85);
  gl_FragColor=vec4(c,clamp((1.-r)*uSize.x*.5+.5,0.,1.));
}`, { uTop: { value: rgb(COLORS.violet) }, uMid: { value: rgb('#4F86EE') }, uLow: { value: rgb('#8FD0FF') } }, 51);
  return q;
}
