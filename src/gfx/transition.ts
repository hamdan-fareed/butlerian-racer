import { Scene, type Texture, type WebGLRenderer } from 'three';
import { COLORS, TRANSITION } from '../config';
import { quad, rgb } from './common';
import type { View } from './view';

/**
 * Draws the finished frame to the screen. While a transition runs, big tiles sweep
 * over the old frame, then break into dots that uncover the new one.
 */
export class TransitionPass {
  private scene = new Scene();
  readonly quad = quad(/* glsl */ `
uniform sampler2D uOld,uNew; uniform float uP,uTile,uFade; uniform vec3 uBlue,uWhite;
void main(){
  vec2 uv=vPx/uSize+.5;
  vec4 now=texture2D(uNew,uv);
  if(uP>=1.){ gl_FragColor=vec4(now.rgb,1.); return; }
  vec4 old=texture2D(uOld,uv);
  if(uFade>.5){ gl_FragColor=vec4(mix(old.rgb,now.rgb,smoothstep(0.,1.,uP)),1.); return; }

  vec2 p=vec2(vPx.x+uSize.x*.5,vPx.y+uSize.y*.5);
  vec2 g=floor(p/uTile), f=fract(p/uTile), n=uSize/uTile;
  // Clusters: neighbouring tiles share a colour, a glyph and roughly a start time.
  float big=vnoise(g*.34+3.7), mid=hash(floor((g+vec2(floor(g.y*.5),0.))/vec2(3.,2.))+5.), h=hash(g+17.);
  float sweep=(g.x*.62+g.y)/(n.x*.62+n.y);        // from the lower left
  float start=sweep*.40+(big-.5)*.24+(mid-.5)*.12+(h-.5)*.03+.10;
  float t=(uP-start)/.24;                          // 0..1 tile, 1..2 dots
  vec3 c;
  if(t<0.) c=old.rgb;
  else if(t<1.){
    bool white=vnoise(g*.3+19.)+(mid-.5)*.35>.5;
    int id=5+(mid>.5?1:0);
    float odd=hash(floor(g/vec2(4.,3.))+71.);
    if(odd>.86) id=0; else if(odd>.74) id=7; else if(odd>.66) id=8; else if(odd>.58) id=9;
    if(h>.93) id=id==5?6:5;
    vec2 q=vec2(f.x,1.-f.y);
    float ink=glyph(id,q);
    if(h<.08) ink=0.;
    c=white?mix(uWhite,uBlue,ink):mix(uBlue,uWhite,ink);
    c+=paper(p/uDpr)*.03;
  } else {
    // 4x4 dots per tile, shrinking to nothing at slightly different times.
    vec2 dg=floor(p/uTile*4.), df=abs(fract(p/uTile*4.)-.5);
    float dh=hash(dg+3.);
    float size=.46*(1.-(t-1.)*(1.+dh*.7));
    bool on=max(df.x,df.y)<size&&dh>(t-1.)*.55;
    vec3 ink=mid>.62?uBlue:mid>.36?old.rgb:vec3(.07);
    c=on?ink:now.rgb;
  }
  gl_FragColor=vec4(c,1.);
}`, {
    uOld: { value: null as Texture | null }, uNew: { value: null as Texture | null },
    uP: { value: 1 }, uTile: { value: 63 }, uFade: { value: 0 },
    uBlue: { value: rgb(COLORS.tileBlue) }, uWhite: { value: rgb(COLORS.tileWhite) },
  });

  constructor() { this.scene.add(this.quad); }

  render(r: WebGLRenderer, v: View, frame: Texture, old: Texture, progress: number, fade: boolean) {
    const u = this.quad.material.uniforms;
    u.uNew.value = frame; u.uOld.value = old; u.uP.value = progress;
    u.uTile.value = v.cell(TRANSITION.tile); u.uFade.value = fade ? 1 : 0;
    v.placeFlat(this.quad, v.width / 2, v.height / 2, v.width, v.height);
    r.render(this.scene, v.flat);
  }
}
