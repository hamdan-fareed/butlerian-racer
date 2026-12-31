import { DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, Vector3 } from 'three';
import { COURSE, FLIGHT, GAP } from '../config';
import { GLSL, material, rgb } from '../gfx/common';
import type { Item } from '../game/course';
import type { Race } from '../game/race';
import { newFrame, type Track } from '../game/track';

const MAX = 90, LONG = GAP.half * 2 + 1;

/** Road that falls away: striped as a warning, then tiles drop out and characters rain into the hole. */
export class Gaps {
  readonly mesh;
  /** Characters streaming up out of the far side, so a hole shows from a long way off. */
  readonly plume;
  private look = new InstancedBufferAttribute(new Float32Array(MAX * 3), 3).setUsage(DynamicDrawUsage);
  private f = newFrame(); private m = new Matrix4(); private p = new Vector3();

  constructor() {
    const geo = new PlaneGeometry(1, 1);
    geo.setAttribute('aLook', this.look);
    const mat = material({
      vertexShader: `attribute vec3 aLook; varying vec2 vQ; flat varying vec3 vL; void main(){ vQ=position.xy; vL=aLook; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }`,
      fragmentShader: GLSL + /* glsl */ `
varying vec2 vQ; flat varying vec3 vL; uniform vec3 uA,uB;
void main(){
  const float C=.5; const vec2 N=vec2(${(FLIGHT.laneWidth / 0.5).toFixed(1)},${(LONG / 0.5).toFixed(1)});
  vec2 q=(vQ+.5)*N, g=floor(q), f=fract(q); f.y=1.-f.y;
  float h=hash(g+vL.y), far=smoothstep(.2,.8,fwidth(q.y)), open=vL.x;
  if(vL.z<hash(floor(g/2.)+vL.y+5.)) discard;
  bool side=g.x<.5||g.x>N.x-1.5, end=g.y<.5||g.y>N.y-1.5;
  // Tiles go from the middle outwards.
  float when=.12+.5*h+.3*length((g+.5)/N-.5);
  float gone=step(when,open);
  vec3 c; float a=1.;
  if(gone<.5){
    float stripe=step(mod(g.x+g.y,4.),1.5), beat=.6+.4*step(.5,fract(uTime*2.5));
    c=mix(vec3(.11,.11,.115),uA*beat,stripe*.8);
    if(side||end) c=uA;
    c=mix(c,vec3(1.),smoothstep(when-.16,when,open)*.8);          // a flash just before it drops
  } else {
    // Looking down: near-black, the far wall of the road lit, characters falling and fading.
    float down=N.y-1.-g.y;
    c=mix(vec3(.02,.026,.028),uB*.42,g.y/N.y*g.y/N.y);
    float lh=hash(vec2(g.x,vL.y)), y=g.y+floor(uTime*(5.+lh*6.)+lh*40.);
    float r=hash(vec2(g.x,y)+vL.y);
    float ink=r<.4?mix(glyph(r<.08?0:r<.16?1:2,f),.35,far):0.;
    c=mix(c,mix(uB,uA,lh),ink*(.45+.55*g.y/N.y));
    if(down<.5) c=mix(uB,uA,.35+.3*h); else if(down<1.5) c=mix(c,uB*.75,mod(g.x+g.y,2.)<.5?.9:.25); else if(down<2.5&&h>.55) c=mix(c,uB*.5,.8);
    if(side) c=mix(c,uA,h<.72?.85:.1);
    if(g.y<.5) c=mix(c,uA,h<.8?1.:.2);
  }
  gl_FragColor=vec4(c,a);
}`,
      uniforms: { uA: { value: rgb('#fff') }, uB: { value: rgb('#fff') } },
    });
    mat.depthTest = true; mat.side = 2;
    this.mesh = new InstancedMesh(geo, mat, MAX);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 11;

    const up = new PlaneGeometry(1, 1);
    up.translate(0, 0.5, 0);
    up.setAttribute('aLook', this.look);
    const rise = material({
      vertexShader: `attribute vec3 aLook; varying vec2 vQ; flat varying vec3 vL; void main(){ vQ=uv; vL=aLook; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }`,
      fragmentShader: GLSL + /* glsl */ `
varying vec2 vQ; flat varying vec3 vL; uniform vec3 uA,uB;
void main(){
  const vec2 N=vec2(9.,6.);
  vec2 q=vQ*N, g=floor(q), f=fract(q); f.y=1.-f.y;
  float far=smoothstep(.2,.8,fwidth(q.y)), col=hash(vec2(g.x,vL.y)), y=g.y-floor(uTime*(6.+col*5.));
  float r=hash(vec2(g.x,y)+vL.y), t=g.y/N.y;
  if(r>(.95-t*.95)*min(vL.x*1.4,1.)) discard;
  float a=mix(glyph(t<.2?0:t<.45?1:t<.7?2:3,f),.55,far)*(1.-t*.5)*min(vL.z,1.);
  if(a<.05) discard;
  gl_FragColor=vec4(mix(uA,uB,t*.8),a);
}`,
      uniforms: mat.uniforms,
    });
    rise.depthTest = true; rise.side = 2;
    this.plume = new InstancedMesh(up, rise, MAX);
    this.plume.frustumCulled = false;
    this.plume.renderOrder = 13;
  }
  setColors(edge: string, deep: string) { this.mesh.material.uniforms.uA.value.set(edge); this.mesh.material.uniforms.uB.value.set(deep); }

  update(track: Track, items: Item[], race: Race, s: number, origin: Vector3) {
    let n = 0;
    const e = this.m.elements, set = (c: number, a: Vector3, l: number) => { e[c] = a.x * l; e[c + 1] = a.y * l; e[c + 2] = a.z * l; e[c + 3] = 0; };
    for (const i of items) {
      if (i.kind !== 'gap' || n >= MAX || i.s > s + COURSE.view * 0.9) continue;
      // The first ship to come near sets it off, so it is open well before anyone gets there.
      if (i.open < 0 && race.racers.some((r) => !r.away && i.s - r.now.s < GAP.trigger * r.pace && i.s > r.now.s)) i.open = Math.max(0, race.clock);
      const f = track.at(i.s, this.f, origin), p = this.p.copy(f.pos).addScaledVector(f.right, i.x).addScaledVector(f.up, 0.035);
      set(0, f.right, FLIGHT.laneWidth); set(4, f.fwd, LONG); set(8, f.up, 1);
      e[12] = p.x; e[13] = p.y; e[14] = p.z; e[15] = 1;
      this.mesh.setMatrixAt(n, this.m);
      const back = LONG / 2 - 0.2;
      set(4, f.up, 1.7); set(8, f.fwd, 1);
      e[12] += f.fwd.x * back; e[13] += f.fwd.y * back; e[14] += f.fwd.z * back;
      this.plume.setMatrixAt(n, this.m);
      this.look.setXYZ(n++, i.open < 0 ? 0 : (race.clock - i.open) / GAP.fall, i.seed % 97, (COURSE.view * 0.88 - (i.s - s)) / 45);
    }
    this.mesh.count = this.plume.count = n;
    this.plume.instanceMatrix.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = this.look.needsUpdate = true;
  }
}
