import { Vector2, Vector4 } from 'three';
import { COLORS } from '../config';
import { quad, rgb } from '../gfx/common';

/** Near-black backdrop with a faint grid of small squares. */
export const createVoid = () =>
  quad(/* glsl */ `
uniform vec3 uColor; uniform float uCell;
void main(){
  vec2 p=vec2(vPx.x+uSize.x*.5,uSize.y*.5-vPx.y);
  vec2 g=mod(p,uCell);
  float line=step(g.x,uDpr)+step(g.y,uDpr);
  // Lines fade in and out across the sheet instead of being uniform.
  float wear=.35+.65*vnoise(p/uCell*.22);
  vec3 c=uColor+min(line,1.)*.05*wear;
  c+=paper(p/uDpr)*.022;
  gl_FragColor=vec4(c,1.);
}`, { uColor: { value: rgb(COLORS.void) }, uCell: { value: 25 } }, 0);

/** The few brighter construction lines. They cross over the planets. */
export const createLines = () =>
  quad(/* glsl */ `
uniform vec4 uV; uniform vec4 uH; uniform float uDraw;
float ln(float d){ return step(0.,d)*step(d,uDpr-.5); }
void main(){
  vec2 p=vec2(vPx.x+uSize.x*.5,uSize.y*.5-vPx.y);
  float x=p.x/uSize.x, y=p.y/uSize.y;
  float a=0.;
  a+=ln(p.x-uV.x)*step(y,uDraw)*.34;
  a+=ln(p.x-uV.y)*step(uH.x,p.y)*step(p.y,uH.x+(uH.y-uH.x)*uDraw)*.3;
  a+=ln(p.y-uH.x)*step(x,uDraw)*.24;
  a+=ln(p.y-uH.y)*step(1.-x,uDraw)*.4;
  gl_FragColor=vec4(vec3(1.),a);
}`, { uV: { value: new Vector4() }, uH: { value: new Vector4() }, uDraw: { value: 1 } }, 30);

/** Screen edges fall away to black. */
export const createVignette = (bottom = 0.27) =>
  quad(/* glsl */ `
uniform float uBottom;
void main(){
  vec2 q=vPx/uSize+.5;
  float bottom=1.-smoothstep(.0,uBottom,q.y);
  float top=smoothstep(.87,1.,q.y);
  float side=smoothstep(.40,.52,abs(q.x-.5));
  float a=1.-(1.-bottom*bottom*.98)*(1.-top*.75)*(1.-side*.4);
  gl_FragColor=vec4(0.,0.,0.,a+(hash(gl_FragCoord.xy)-.5)/255.);
}`, { uBottom: { value: bottom } }, 90);

/** The same grid sheet, but pinned to the sky so it turns with the camera. */
export const createSky = () =>
  quad(/* glsl */ `
uniform vec3 uColor; uniform float uCell,uRoll; uniform vec2 uLook;
float ln(float d,float w){ return 1.-smoothstep(w*.5,w*.5+1.,abs(d)); }
void main(){
  float c=cos(uRoll), s=sin(uRoll);
  vec2 p=vec2(c*vPx.x-s*vPx.y,s*vPx.x+c*vPx.y)+uLook;
  vec2 g=mod(p+uCell*.5,uCell)-uCell*.5;
  float wear=.35+.65*vnoise(p/uCell*.22);
  vec3 col=uColor+max(ln(g.x,uDpr),ln(g.y,uDpr))*.05*wear;
  // A few construction lines, far apart.
  vec2 big=vec2(uCell*23.,uCell*13.), b=mod(p+big*.5,big)-big*.5;
  col+=max(ln(b.x,uDpr)*.22,ln(b.y,uDpr)*.16);
  col+=paper(vPx/uDpr)*.022;
  gl_FragColor=vec4(col,1.);
}`, { uColor: { value: rgb(COLORS.void) }, uCell: { value: 25 }, uRoll: { value: 0 }, uLook: { value: new Vector2() } }, 0);
