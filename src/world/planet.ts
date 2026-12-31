import { Vector2, Vector4 } from 'three';
import { COLORS, STYLE } from '../config';
import { quad, rgb } from '../gfx/common';
import type { View } from '../gfx/view';

export interface PlanetOptions {
  colors: [string, string, string];
  /** Where the first colour is brightest, in planet radii from the centre (y up). */
  focus: [number, number];
  /** Distance over which the gradient runs, in radii. */
  spread: number;
  /** Direction of the bright rim, degrees counter-clockwise from the right. */
  rimAngle: number;
  /** Which side breaks up, and how. Leave out for a clean planet. */
  dissolve?: { angle: number; arc: number; eat: number; band: number; seed: number };
  order: number;
  depth: number;
}

const rad = (d: number) => (d * Math.PI) / 180;

/**
 * A sphere drawn as a camera-facing disc, because the dissolve has to scatter
 * tiles and characters beyond the sphere's own outline.
 */
export function createPlanet(o: PlanetOptions) {
  const d = o.dissolve;
  const mesh = quad(/* glsl */ `
uniform vec3 uA,uB,uC; uniform float uR,uCell,uSpread,uGrain; uniform vec2 uFocus,uRim; uniform vec4 uDis,uDis2;
void main(){
  vec2 p=vPx/uR; float r=length(p);
  // Nothing to draw outside the disc, except where it is breaking up.
  if(r>1.+2./uR&&(uDis2.x<=0.||dot(p/r,uDis.xy)<cos(uDis.z)-.03)) discard;
  float t=clamp(length(p-uFocus)/uSpread,0.,1.);
  vec3 col=ramp3(uA,uB,uC,t);
  float facing=max(dot(p/max(r,.001),uRim),0.);
  float inPx=(1.-r)*uR/uDpr;                       // CSS px inside the outline
  col=mix(col,vec3(1.),exp(-max(inPx,0.)/16.)*.26*facing);
  col=mix(col,vec3(1.),smoothstep(3.2,.6,inPx)*.62*pow(facing,1.4));
  col+=paper(vPx/uDpr)*uGrain*2.;
  float disc=clamp((1.-r)*uR+.5,0.,1.);
  float a=disc;

  if(uDis2.x>0.){
    vec2 g=floor(vPx/uCell), f=fract(vPx/uCell); f.y=1.-f.y;
    vec2 cp=(g+.5)*uCell/uR; float rc=length(cp);
    float m=smoothstep(cos(uDis.z),1.,dot(cp/max(rc,.001),uDis.xy));
    if(m>0.){
      vec2 gs=g+uDis2.y;
      float drift=floor(uTime*6.)/6.;
      float n=vnoise(gs*.12+vec2(drift*.05,-drift*.035));
      float n2=vnoise(gs*.42-drift*.08);
      // e: 0 where the solid planet stops, 1 where dense characters stop.
      float e=(rc-1.+uDis.w*m)*uR/uCell/uDis2.x+(n-.5)*1.7*m+(n2-.5)*.55*m;
      // Taper at both ends of the arc: back into the disc inside, into nothing outside.
      e+=(1.-smoothstep(0.,.35,m))*(rc<1.?-1.1:2.5);
      float h=hash(gs), chk=mod(g.x+g.y,2.);
      float beat=hash(gs+floor(uTime*2.5+h*9.)*3.7);
      int id=-1; float ga=1.;
      if(e<0.){ }
      else if(e<.14){ if(chk>.5&&h<.5) id=0; }
      else if(e<.42){ if(chk>.5) id=h>.5?0:1; }
      else if(e<.62){ if(chk>.5||h>.38) id=beat>.85?0:1; }
      else if(e<.8){ id=beat>.8?1:2; }
      else if(e<1.){ id=h<.75?3:2; ga=.85; if(h>.86) id=-2; }
      else {
        float keep=.2*exp(-(e-1.)*1.25)*smoothstep(3.6,2.4,e);
        id=h<keep?(beat<.35?3:beat<.6?2:4):-2; ga=.75;
      }
      if(beat<.07) ga*=.35;
      if(id==-1&&m>.3) a=step(rc,1.);              // whole tiles, never slivers
      if(id==-2) a=0.;
      else if(id>=0) a=glyph(id,f)*ga*smoothstep(.0,.3,m);
      // Loose characters outside the disc keep the colour of the edge they left.
      if(id!=-1){ col=ramp3(uA,uB,uC,clamp(length(p*min(1.,.93/r)-uFocus)/uSpread,0.,1.)); col=mix(col,vec3(1.),.08); }
    }
  }
  gl_FragColor=vec4(col,a);
}`, {
    uA: { value: rgb(o.colors[0]) }, uB: { value: rgb(o.colors[1]) }, uC: { value: rgb(o.colors[2]) },
    uR: { value: 1 }, uCell: { value: 14 }, uSpread: { value: o.spread }, uGrain: { value: STYLE.grain },
    uFocus: { value: new Vector2(...o.focus) },
    uRim: { value: new Vector2(Math.cos(rad(o.rimAngle)), Math.sin(rad(o.rimAngle))) },
    uDis: { value: d ? new Vector4(Math.cos(rad(d.angle)), Math.sin(rad(d.angle)), rad(d.arc), d.eat) : new Vector4() },
    uDis2: { value: d ? new Vector4(d.band, d.seed, 0, 0) : new Vector4() },
  }, o.order);
  const u = mesh.material.uniforms;
  return {
    mesh,
    setColors(c: [string, string, string]) { u.uA.value.set(c[0]); u.uB.value.set(c[1]); u.uC.value.set(c[2]); },
    /** Position and radius in U. */
    place(v: View, x: number, y: number, r: number) {
      const R = r * v.u, cell = v.cell(STYLE.cell);
      u.uR.value = R; u.uCell.value = cell;
      const size = 2 * R + (d ? cell * d.band * 5 : 4);
      v.placeQuad(mesh, x, y, size, size, o.depth);
    },
    /** Hang it in the 3D sky. px: device pixels per world unit at its distance, for grain and tiles. */
    hang(v: View, radius: number, px: number) {
      const R = radius * px, cell = v.cell(STYLE.cell * 1.3), size = 2 * R + (d ? cell * d.band * 5 : 4);
      u.uR.value = R; u.uCell.value = cell; u.uSize.value.set(size, size);
      mesh.scale.set(size / px, size / px, 1);
    },
  };
}

/** Small glossy sphere plus its blurred reflection in whatever it rests on. */
export function createOrb(order: number, depth: number) {
  const mesh = quad(/* glsl */ `
uniform vec3 uTop,uMid,uLow; uniform float uR;
vec3 body(vec2 p){
  float r=length(p);
  float t=clamp(length(p-vec2(-.45,1.0))/2.0,0.,1.);
  vec3 c=ramp3(uTop,uMid,uLow,t);
  c=mix(c,vec3(.93,.97,1.),smoothstep(1.05,.0,length(p-vec2(.3,-.9)))*.85);
  c=mix(c,vec3(.72,.62,1.),smoothstep(.72,1.,r)*.4*smoothstep(-.3,.9,p.y));
  return c+paper(p*uR/uDpr)*.07;
}
void main(){
  // Upper half of the quad is the orb, lower half its mirror image.
  vec2 up=(vPx-vec2(0.,uR))/uR, dn=(vPx+vec2(0.,uR))/uR;
  float a=clamp((1.-length(up))*uR+.5,0.,1.);
  float fall=clamp((1.-dn.y)*.5,0.,1.);            // 0 at contact, 1 far away
  float soft=mix(.03,.42,fall);
  float ra=smoothstep(1.+soft*.35,1.-soft,length(dn))*mix(.62,.28,fall);
  vec3 c=vPx.y>0.?body(up):body(vec2(dn.x,-dn.y)*.96);
  gl_FragColor=vec4(c,vPx.y>0.?a:ra);
}`, {
    uTop: { value: rgb(COLORS.violet) }, uMid: { value: rgb('#4F86EE') }, uLow: { value: rgb('#8FD0FF') }, uR: { value: 1 },
  }, order);
  return {
    mesh,
    /** x, y is the point where the orb touches the surface. */
    place(v: View, x: number, y: number, r: number) {
      const R = r * v.u;
      mesh.material.uniforms.uR.value = R;
      v.placeQuad(mesh, x, y, R * 2.9, R * 4.4, depth);
    },
  };
}
