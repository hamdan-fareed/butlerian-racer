import { BoxGeometry, BufferAttribute, BufferGeometry, Mesh, Vector3 } from 'three';
import { COLORS, COURSE } from '../config';
import { GLSL, material, rgb } from '../gfx/common';
import { newFrame, type Track } from '../game/track';

const X = 11.6, TOP = 15, W = 1.9;

/**
 * The gate between two stages: a huge frame clad in the same tiles as the transition it sets off.
 * The finish wears a plain checkerboard.
 */
export class Gate {
  readonly mesh;
  private f = newFrame(); private back = new Vector3();

  constructor() {
    const pos: number[] = [], nor: number[] = [], film: number[] = [];
    const add = (g: BufferGeometry, x: number, y: number, isFilm: number) => {
      const a = g.toNonIndexed().attributes;
      for (let i = 0; i < a.position.count; i++) {
        pos.push(a.position.getX(i) + x, a.position.getY(i) + y, a.position.getZ(i));
        nor.push(a.normal.getX(i), a.normal.getY(i), a.normal.getZ(i)); film.push(isFilm);
      }
    };
    for (const s of [-1, 1]) add(new BoxGeometry(W * 2, TOP + 8, 3.4), s * X, (TOP - 8) / 2, 0);
    add(new BoxGeometry(X * 2 + W * 2 + 1.6, W * 2, 4), 0, TOP + W, 0);
    add(new BoxGeometry(X * 2 - W * 2, TOP, 0.01), 0, TOP / 2, 1);
    const g = new BufferGeometry();
    for (const [name, a, n] of [['position', pos, 3], ['normal', nor, 3], ['aFilm', film, 1]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(a), n));
    const mat = material({
      vertexShader: 'attribute float aFilm; varying vec3 vO,vN; flat varying float vF; void main(){ vO=position; vN=normal; vF=aFilm; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: GLSL + /* glsl */ `
varying vec3 vO,vN; flat varying float vF; uniform vec3 uBlue,uWhite,uNext,uRed; uniform float uFinish,uSeen,uShut;
void main(){
  vec2 q=abs(vN.y)>.5?vO.xz:abs(vN.x)>.5?vO.zy:vO.xy;
  const float C=.95; vec2 g=floor(q/C+.5), f=fract(q/C+.5); f.y=1.-f.y;
  float h=hash(g+7.), beat=hash(g+floor(uTime*2.+h*7.)), far=smoothstep(.3,.9,fwidth(q.x)/C*4.);
  if(uSeen<hash(g+2.)) discard;
  // Shutting: from the top down the tiles turn into red characters, until they fill the opening.
  float fall=uShut*1.5-(1.-clamp(vO.y/${(TOP + W * 2).toFixed(1)},0.,1.))*.5;
  if(uShut>0.&&hash(g+13.)<fall){
    float rain=hash(vec2(g.x,g.y+floor(uTime*(7.+hash(vec2(g.x,3.))*8.))));
    float a=vF>.5&&uShut<1.&&rain>uShut*.7?0.:mix(glyph(rain<.3?0:rain<.6?1:rain<.85?2:3,f),.6,far);
    if(a<.05) discard;
    gl_FragColor=vec4(mix(uRed,vec3(1.,.62,.6),step(.8,rain)),a); return;
  }
  if(vF>.5){
    // The opening: characters gathering towards the frame, clear in the middle.
    vec2 e=vec2(${(X - W).toFixed(1)}-abs(vO.x),${TOP.toFixed(1)}-vO.y); float d=min(e.x,e.y);
    float keep=smoothstep(4.2,0.,d)*.8;
    if(beat>keep||uFinish>.5&&d>1.9) discard;
    float a=mix(glyph(d<1.?0:d<2.2?1:2,f),.4,far);
    if(a<.05) discard;
    gl_FragColor=vec4(uFinish>.5?uWhite:uNext,a); return;
  }
  float chk=mod(g.x+g.y,2.);
  vec3 c;
  if(uFinish>.5) c=mix(vec3(.1),uWhite,chk);
  else {
    // Clusters of blue and off-white, some tiles carrying a glyph.
    float mid=hash(floor((g+vec2(floor(g.y*.5),0.))/vec2(3.,2.))+floor(uTime*.8)*.37), white=step(.52,mid);
    int id=5+(mid>.75||mid<.2?1:0); if(h>.86) id=7; else if(h>.78) id=8; else if(h>.7) id=0;
    float ink=h<.35?0.:mix(glyph(id,f),.3,far);
    c=mix(mix(uBlue,uWhite,white),mix(uWhite,uBlue,white),ink);
  }
  c*=abs(vN.z)>.5?1.:abs(vN.y)>.5?.5:.68;
  gl_FragColor=vec4(c,1.);
}`,
      uniforms: { uBlue: { value: rgb(COLORS.tileBlue) }, uWhite: { value: rgb(COLORS.tileWhite) }, uNext: { value: rgb('#fff') }, uFinish: { value: 0 }, uSeen: { value: 1 }, uShut: { value: 0 }, uRed: { value: rgb(COLORS.danger) } },
    });
    mat.depthTest = true; mat.depthWrite = true; mat.side = 2;
    this.mesh = new Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 13;
  }
  /** at: where it stands. next: edge colour of the zone behind it, or null for the finish. shut: 0 open, 1 closed. */
  update(track: Track, at: number, s: number, origin: Vector3, next: string | null, shut = 0) {
    const seen = (COURSE.view - (at - s)) / 50;
    this.mesh.visible = seen > 0 && at > s - 12;
    if (!this.mesh.visible) return;
    const f = track.at(at, this.f, origin), u = this.mesh.material.uniforms;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.matrix.makeBasis(f.right, f.up, this.back.copy(f.fwd).negate()).setPosition(f.pos);
    this.mesh.matrixWorldNeedsUpdate = true;
    u.uSeen.value = seen; u.uShut.value = shut; u.uFinish.value = next ? 0 : 1;
    if (next) u.uNext.value.set(next);
  }
}
