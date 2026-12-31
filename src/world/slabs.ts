import { BoxGeometry, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, Vector3 } from 'three';
import { COLORS, COURSE } from '../config';
import { GLSL, material, rgb } from '../gfx/common';
import type { Course } from '../game/course';
import { newFrame, type Frame, type Track } from '../game/track';

const MAX = 170;
const KIND = { prop: 2, post: 3 } as const;

/** The slabs beside the track, drawn in one go: monoliths and rhythm posts. */
export class Slabs {
  readonly mesh;
  private size = new InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(DynamicDrawUsage);
  private look = new InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(DynamicDrawUsage);
  private f = newFrame();
  private m = new Matrix4();
  private p = new Vector3();

  constructor() {
    const geo = new BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    geo.setAttribute('aSize', this.size);
    geo.setAttribute('aLook', this.look);
    const mat = material({
      vertexShader: /* glsl */ `
attribute vec3 aSize,aLook; varying vec3 vO,vN,vS; flat varying vec3 vL;
void main(){ vO=position*aSize; vN=normal; vS=aSize; vL=aLook; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }`,
      fragmentShader: GLSL + /* glsl */ `
varying vec3 vO,vN,vS; flat varying vec3 vL; uniform vec3 uBase,uHot,uBody,uCool;
vec3 slab(float u,float half_,float v,float seed,bool front){
  float lean=v+u*(front?-.10:.10);
  float f1=lean*.78+vnoise(vec2(lean*.4,seed))*1.1, k=floor(f1);
  float cut=step(.5+(hash(vec2(k,seed+2.))-.5)*1.5,(u+half_)/(2.*half_));
  float s=hash(vec2(k*1.7+cut*3.1,seed)), thin=hash(vec2(floor(lean*2.3+cut*.4),seed+cut*4.+6.));
  float lum=(front?.62:.42)+(s-.5)*.42+(thin>.72?.3:0.)*(.4+.6*s)-smoothstep(.16,0.,fract(f1))*.13;
  return uBase*max(lum,.16);
}
void main(){
  bool top=vN.y>.5, front=abs(vN.z)>.5;
  float kind=vL.x, seed=vL.y;
  float u=front?vO.x:vO.z, half_=(front?vS.x:vS.z)*.5, v=vS.y-vO.y;
  vec3 c;
  if(kind<2.5){
    if(top) c=uBase*1.25;
    else {
      c=slab(u*.6,half_*.6,v*.6,seed,front);
      c+=smoothstep(.35,.05,v)*.1;
      // Coloured columns climbing one side.
      float C=.9; vec2 g=floor(vec2(u+half_,vO.y)/C), f=fract(vec2(u+half_,vO.y)/C); f.y=1.-f.y;
      float peak=hash(vec2(seed,4.)), x=(g.x+.5)*C/(2.*half_);
      float hill=exp(-pow((x-peak)/.24,2.))*.5+hash(vec2(g.x,seed))*.16;
      float e=g.y*C/vS.y-hill-.3, far=smoothstep(.15,.6,fwidth(u+vO.y)/C), h=hash(g+seed);
      vec3 tone=ramp3(uHot,uBody,uCool,clamp(abs(x-peak)*3.+hash(vec2(g.x,9.))*.3,0.,1.));
      if(front){ if(e<0.) c=mix(c,tone*(.5+.5*smoothstep(-.5,0.,e)),.9); else if(h<.7-e*7.) c=mix(c,tone,mix(glyph(h<.3?0:h<.5?1:2,f),.3,far)); }
    }
  } else {
    // Posts: charcoal with a lit cap.
    float cap=smoothstep(vS.y-.95,vS.y-.9,vO.y);
    c=mix(uBase*(front?.9:.6),mix(uBody,uHot,.3),cap);
  }
  c+=paper(gl_FragCoord.xy)*.03;
  // Things far off arrive tile by tile.
  float hb=hash(floor(vec2(u,vO.y)/.6)+seed);
  if(vL.z<hb) discard;
  gl_FragColor=vec4(c,1.);
}`,
      uniforms: {
        uBase: { value: rgb(COLORS.monolith) }, uHot: { value: rgb('#fff') }, uBody: { value: rgb('#fff') },
        uCool: { value: rgb(COLORS.sky) },
      },
    });
    mat.depthTest = mat.depthWrite = true;
    this.mesh = new InstancedMesh(geo, mat, MAX);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 12;
  }

  setColors([cool, hot, body]: string[]) { const u = this.mesh.material.uniforms; u.uHot.value.set(hot); u.uBody.value.set(body); u.uCool.value.set(cool); }

  private put(i: number, f: Frame, x: number, y: number, w: number, h: number, d: number, kind: number, seed: number, seen: number, upright: boolean) {
    const p = this.p.copy(f.pos).addScaledVector(f.right, x), e = this.m.elements;
    if (upright) {
      p.y += y;
      e[0] = w; e[1] = 0; e[2] = 0; e[4] = 0; e[5] = h; e[6] = 0; e[8] = 0; e[9] = 0; e[10] = d;
    } else {
      p.addScaledVector(f.up, y);
      e[0] = f.right.x * w; e[1] = f.right.y * w; e[2] = f.right.z * w;
      e[4] = f.up.x * h; e[5] = f.up.y * h; e[6] = f.up.z * h;
      e[8] = -f.fwd.x * d; e[9] = -f.fwd.y * d; e[10] = -f.fwd.z * d;
    }
    e[3] = e[7] = e[11] = 0; e[15] = 1; e[12] = p.x; e[13] = p.y; e[14] = p.z;
    this.mesh.setMatrixAt(i, this.m);
    this.size.setXYZ(i, w, h, d);
    this.look.setXYZ(i, kind, seed % 97, seen);
  }

  update(track: Track, course: Course, s: number, origin: Vector3) {
    let i = 0;
    const V = COURSE.view;
    const seen = (at: number, from: number, len: number) => (V * from - (at - s)) / len;
    for (const p of course.props) {
      if (p.s < s - 20 || p.s > s + V || i >= MAX) continue;
      this.put(i++, track.at(p.s, this.f, origin), p.x, p.base, p.w, p.h, p.d, p.post ? KIND.post : KIND.prop, p.seed, seen(p.s, 1, 60), !p.post);
    }
    this.mesh.count = i;
    this.mesh.instanceMatrix.needsUpdate = this.size.needsUpdate = this.look.needsUpdate = true;
  }
}
