import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, type Vector3 } from 'three';
import { COURSE } from '../config';
import { GLSL, material, rgb } from '../gfx/common';
import { halfWidth, type Stage } from '../game/course';
import { newFrame, type Track } from '../game/track';

const ROWS = 180, GAP = 2, EDGE = 5.5;

/** The track surface: the background's grid made solid, crumbling into tiles and characters at the sides. */
export class Ribbon {
  readonly mesh;
  private pos = new Float32Array(ROWS * 2 * 3);
  private uv = new Float32Array(ROWS * 2 * 3);
  private frame = newFrame();

  constructor(edge: string, glow: string) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('road', new BufferAttribute(this.uv, 3).setUsage(DynamicDrawUsage));
    const idx: number[] = [];
    for (let i = 0; i + 1 < ROWS; i++) { const a = i * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    g.setIndex(idx);
    const mat = material({
      vertexShader: 'attribute vec3 road; varying vec2 vR; varying float vH; void main(){ vR=road.xy; vH=road.z; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: GLSL + /* glsl */ `
varying vec2 vR; varying float vH; uniform vec3 uEdge,uGlow; uniform float uShip,uView,uRush;
float line(float x,float period,float w){ float d=abs(mod(x+period*.5,period)-period*.5), a=fwidth(x); return (1.-smoothstep(w,w+a*1.2,d))*min(1.,w*2.5/max(a,.0001)); }
void main(){
  const float C=.75;
  vec2 q=vR/C, g=floor(q), f=fract(q); f.y=1.-f.y;
  float uHalf=floor(vH/C*2.+.5)*C*.5;                  // whole tiles, so the edge steps in and out
  float ahead=vR.y-uShip;
  float blur=smoothstep(.12,.6,fwidth(q.y));            // glyphs melt into flat tone far away
  float h=hash(mod(g,4096.)), chk=mod(g.x+g.y,2.);
  float ax=abs((g.x+.5)*C);
  vec3 col=vec3(.098,.098,.103);
  // Grid: long lines always, cross lines soften as speed smears them.
  col+=line(vR.x,C,.012)*.045+line(vR.y,C,.02)*.045*(1.-uRush);
  col+=line(vR.y,C*8.,.06)*.17+line(vR.x+uHalf,uHalf*2.,.05)*.1;
  col+=(h-.5)*.014;
  // Dashes stretched along the direction of travel.
  float lane=floor(q.x*2.), lh=hash(vec2(lane,3.));
  float run=floor(vR.y/mix(9.,26.,uRush)+lh*13.);
  col+=step(.93,hash(vec2(lane,run)))*mix(.05,.13,uRush)*(1.-blur*.5);
  float a=1.;
  // Sides: a lit kerb, then checker, characters and dust.
  float ragged=vnoise(vec2(g.y*.22,sign(vR.x)*7.))*2.6+hash(vec2(g.y,sign(vR.x)))*1.1;
  float e=(ax-uHalf)/C+.5;                                // tiles past the edge
  if(ax>uHalf-C*1.5) col=mix(uEdge,uGlow,h*.6)*(.82+.18*chk);
  if(ax>uHalf-C*3.5&&ax<uHalf-C*1.5&&chk>.5&&h<.34) col=mix(col,uEdge,.75);
  if(e>0.){
    float k=e-ragged;
    float solid=k<0.?1.:0.;
    int id=-1;
    if(k<0.&&k>-1.6&&chk>.5) id=h>.5?0:1;
    else if(k>=0.&&k<1.2) id=h>.35?1:2;
    else if(k>=1.2) id=h<.3?(h<.12?3:2):-2;
    float beat=hash(g+floor(uTime*3.+h*9.));
    col=mix(uEdge,uGlow,.35+.4*h);
    if(id==-2) a=0.;
    else if(id>=0) a=mix(glyph(id,f),.38,blur)*(beat<.1?.4:1.);
    else a=solid;
  }
  // The far end is still being assembled.
  float build=(ahead-uView*.66)/(uView*.3);
  float hb=hash(floor(g/vec2(2.,2.))+9.);
  if(build>hb){ if(build>hb+.25) a=0.; else { col=mix(col,uEdge,.8); a*=mix(glyph(h>.5?0:1,f),.4,blur); } }
  if(a<.02) discard;
  gl_FragColor=vec4(col,a);
}`,
      uniforms: {
        uEdge: { value: rgb(edge) }, uGlow: { value: rgb(glow) }, uShip: { value: 0 }, uView: { value: COURSE.view }, uRush: { value: 0 },
      },
    });
    mat.depthTest = mat.depthWrite = true;
    mat.side = 2;
    this.mesh = new Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
  }

  setColors(edge: string, glow: string) { this.mesh.material.uniforms.uEdge.value.set(edge); this.mesh.material.uniforms.uGlow.value.set(glow); }

  update(track: Track, stages: Stage[], s: number, origin: Vector3, rush: number) {
    const start = Math.floor((s - 14) / GAP) * GAP, f = this.frame;
    for (let i = 0; i < ROWS; i++) {
      const d = start + i * GAP;
      track.at(d, f, origin);
      const half = halfWidth(stages, Math.max(0, d)), w = half + EDGE;
      for (const k of [0, 1]) {
        const x = k ? w : -w, n = i * 2 + k;
        // Sides sag slightly, so the road reads as a ribbon rather than a floor.
        this.pos[n * 3] = f.pos.x + f.right.x * x; this.pos[n * 3 + 1] = f.pos.y + f.right.y * x; this.pos[n * 3 + 2] = f.pos.z + f.right.z * x;
        this.uv[n * 3] = x; this.uv[n * 3 + 1] = d; this.uv[n * 3 + 2] = half;
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.road.needsUpdate = true;
    const u = this.mesh.material.uniforms;
    u.uShip.value = s; u.uRush.value = rush;
  }
}
