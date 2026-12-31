import { BoxGeometry, Group, Mesh, Vector2, Vector3 } from 'three';
import { COLORS } from '../config';
import { GLSL, material, quad, rgb } from '../gfx/common';
import type { View } from '../gfx/view';

/** Matte charcoal block. Dimensions in U; the origin is the centre of its top face. */
export function createMonolith(w: number, d: number, seed: number, order: number, shadow = 0) {
  const h = 34;
  const geo = new BoxGeometry(w, h, d);
  geo.translate(0, -h / 2, 0);
  const mat = material({
    vertexShader: /* glsl */ `
varying vec3 vO,vN; uniform float uYaw,uTip;
void main(){ vO=position; vN=normal;
  float c=cos(uYaw), s=sin(uYaw);
  vec3 q=vec3(c*position.x+s*position.z, position.y, c*position.z-s*position.x);
  // Tip the top towards us with a shear, so the sides stay perfectly vertical.
  q.y-=q.z*uTip; q.z*=.15;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(q,1.); }`,
    fragmentShader: GLSL + /* glsl */ `
varying vec3 vO,vN; uniform vec3 uSize3,uBase; uniform float uSeed,uShadow,uDpr;
void main(){
  bool top=vN.y>.5, front=vN.z>.5;
  float u=front?vO.x:-vO.z, halfU=front?uSize3.x*.5:uSize3.z*.5;
  float v=-vO.y;
  vec3 c;
  if(top){
    vec2 q=vO.xz/uSize3.xz;                       // -.5..+.5
    c=uBase*(.95+.45*(q.y-q.x*.5));
    float edge=min(.5-abs(q.x),.5-abs(q.y))*uSize3.x;
    c+=smoothstep(.26,.05,edge)*.07;
    c*=1.-uShadow*smoothstep(.62,.05,length(q*vec2(1.,1.15)));
  } else {
    // Long slabs that lean along the face; every few of them one is broken and slipped.
    float lean=v+u*(front?-.10:.10);
    float f1=lean*.78+vnoise(vec2(lean*.4,uSeed))*1.1, k=floor(f1);
    float cut=step(.5+(hash(vec2(k,uSeed+2.))-.5)*1.5,(u+halfU)/(2.*halfU));
    float slab=hash(vec2(k*1.7+cut*3.1,uSeed));
    float f2=lean*2.3+cut*.4, thin=hash(vec2(floor(f2),uSeed+cut*4.+6.));
    float lum=(front?.60:.40)+(slab-.5)*.42+(thin>.72?.30:0.)*(.4+.6*slab);
    lum+=(vnoise(vec2(u*.28+uSeed+k*3.,lean*.9))-.5)*.28;
    lum-=smoothstep(.16,.0,fract(f1))*.13;        // shadow line under each slab
    c=uBase*max(lum,.16);
    c+=smoothstep(.2,.04,v)*.10;                  // bevel along the top
    c+=smoothstep(.13,.02,halfU-abs(u))*.035*step(0.,front?-u:u);
    c+=smoothstep(3.5,0.,v)*.018;
  }
  c+=paper(gl_FragCoord.xy/uDpr)*.035;
  gl_FragColor=vec4(c,1.);
}`,
    uniforms: {
      uSize3: { value: new Vector3(w, h, d) }, uBase: { value: rgb(COLORS.monolith) },
      uSeed: { value: seed }, uShadow: { value: shadow }, uYaw: { value: 0.72 }, uTip: { value: 0.27 },
    },
  });
  const box = new Mesh(geo, mat);
  box.renderOrder = order;
  const group = new Group();
  group.add(box);
  return {
    group,
    place(v: View, x: number, y: number, depth: number) { group.scale.setScalar(v.place(group, x, y, depth)); },
  };
}

/** Coloured pixel columns with characters rising off them, around a monolith's base. */
export function createColumns(colors: [string, string, string], seed: number, peak: number, order: number) {
  const mesh = quad(/* glsl */ `
uniform vec3 uA,uB,uC; uniform float uCell,uSeed,uPeak,uGrow;
void main(){
  vec2 p=vec2(vPx.x+uSize.x*.5,vPx.y+uSize.y*.5);
  vec2 g=floor(p/uCell), f=fract(p/uCell); f.y=1.-f.y;
  float x=(g.x+.5)*uCell/uSize.x, rows=uSize.y/uCell;
  float tick=floor(uTime*3.);
  float hill=exp(-pow((x-uPeak)/.17,2.))+.5*exp(-pow((x-fract(uPeak+.52))/.1,2.));
  float jag=hash(vec2(g.x,uSeed))*.24+hash(vec2(g.x,uSeed+floor(tick/3.+hash(vec2(g.x,2.))*3.)))*.07;
  float hgt=(hill*.46+jag*(.45+hill))*rows*uGrow;
  float e=g.y-floor(hgt);                         // cells above the column top
  float across=clamp(abs(x-uPeak)*6.5+hash(vec2(g.x,uSeed+4.))*.4-.1,0.,1.);
  vec3 col=ramp3(uB,uC,uA,across);
  float h=hash(g+uSeed), beat=hash(g+floor(uTime*3.+h*7.)*1.3);
  float a=0.;
  if(e<-1.) a=1.;
  else if(e<0.) a=h>.3?1.:.45;
  else {
    float reach=1.5+hill*rows*.24;
    float keep=.8*pow(max(1.-e/reach,0.),1.1);
    if(h<keep){ int id=e<reach*.35?(beat>.5?0:1):e<reach*.65?(beat>.5?1:2):(beat>.4?3:2); a=glyph(id,f)*(beat<.12?.3:.95); col=mix(col,uA,.75); col=mix(col,vec3(1.),.12); }
  }
  col*=.72+.28*clamp(g.y/max(hgt,1.),0.,1.);
  col*=1.-.07*mod(g.x+g.y,2.)*step(e,-1.);
  col+=paper(p/uDpr)*.1;
  gl_FragColor=vec4(col,a);
}`, {
    uA: { value: rgb(colors[0]) }, uB: { value: rgb(colors[1]) }, uC: { value: rgb(colors[2]) },
    uCell: { value: 14 }, uSeed: { value: seed }, uPeak: { value: peak }, uGrow: { value: 1 },
  }, order);
  const u = mesh.material.uniforms;
  return {
    mesh,
    grow(k: number) { u.uGrow.value = k; },
    setColors(c: [string, string, string]) { u.uA.value.set(c[0]); u.uB.value.set(c[1]); u.uC.value.set(c[2]); },
    /** Centre x and width in U; stands on the bottom of the screen. */
    place(v: View, x: number, w: number, h: number, depth: number) {
      const cell = v.cell(0.42), size = new Vector2(Math.round((w * v.u) / cell) * cell, Math.round((h * v.u) / cell) * cell);
      u.uCell.value = cell;
      v.placeQuad(mesh, x, 36 - size.y / v.u / 2, size.x, size.y, depth);
    },
  };
}
