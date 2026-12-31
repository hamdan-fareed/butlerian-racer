import { ENTER, STYLE } from '../config';
import { clamp01, quad } from '../gfx/common';
import type { View } from '../gfx/view';
import { Label } from './text';

const ROWS = 5, CORE = 14, SPREAD = 9, PAD = 3;

/** White pixel slab whose ends crumble into tiles and characters. */
export class TileButton {
  readonly quad;
  readonly label: Label;
  private hover = 0;
  hovered = false;

  constructor(text: string, order: number) {
    this.label = new Label(text, 800, '#171717', order + 1);
    this.quad = quad(/* glsl */ `
uniform float uCell,uBuild,uHover;
void main(){
  vec2 p=vec2(vPx.x+uSize.x*.5,uSize.y*.5-vPx.y);
  vec2 g=floor(p/uCell), f=fract(p/uCell), n=floor(uSize/uCell+.5);
  float row=g.y-${PAD}.;
  float out_=abs(g.x+.5-n.x*.5)-${CORE / 2}.;      // cells past the solid core
  float vert=max(max(-row,row-${ROWS - 1}.),0.);    // cells above or below the slab
  float h=hash(g+3.), beat=hash(g+floor(uTime*3.5+h*5.)*2.1);
  float a=0.; vec3 c=vec3(1.); int id=-1;
  bool slab=vert<.5;
  // Crumbling ends: solid, then checkered, then characters.
  float bite=1.2+hash(vec2(row,sign(g.x+.5-n.x*.5)))*1.3+uHover*1.6;
  float chk=mod(g.x+g.y,2.);
  if(slab){
    if(out_<bite*.55) a=1.;
    else if(out_<bite+1.6) a=chk;
    else { float keep=.5*exp(-(out_-bite-1.6)*mix(.55,.3,uHover)); if(h<keep) id=beat>.5?1:2; }
    if(a>.5&&out_>0.) c=vec3(mix(.97,.86,hash(g+9.)));
  } else {
    float keep=(uHover*.34)*step(0.,out_+4.)*exp(-(vert-1.)*1.1-max(out_-3.,0.)*.4);
    if(h<keep) id=beat>.5?3:2;
  }
  // Assembly: every cell starts as a loose character and locks in at its own moment.
  float when=hash(g*1.7+11.)*.55+clamp((out_+7.)/16.,0.,1.)*.4;
  if(uBuild<1.&&uBuild<when){
    float seen=step(hash(g+21.)*.7,uBuild*1.5)*step(vert,1.5);
    float dense=exp(-max(out_,0.)*.25)*(vert>0.?.35:.75);
    a=0.; id=(seen>.5&&hash(g+40.)<dense)?(hash(g+floor(uTime*14.))>.5?0:1):-1;
  }
  if(id>=0) a=glyph(id,f)*(beat<.15?.45:.95);
  c-=.055*smoothstep(0.,${ROWS}.,row+f.y)*step(-.5,row);
  gl_FragColor=vec4(c,a);
}`, { uCell: { value: 14 }, uBuild: { value: 0 }, uHover: { value: 0 } }, order);
  }

  /** Left edge and top in U; t = seconds since the button started to appear. Returns its CSS rectangle. */
  place(v: View, x: number, y: number, t: number, dt: number) {
    this.hover += ((this.hovered ? 1 : 0) - this.hover) * Math.min(1, dt * 12);
    const cell = v.cell(STYLE.cell), u = this.quad.material.uniforms;
    const build = clamp01(t / ENTER.button);
    u.uCell.value = cell; u.uBuild.value = build; u.uHover.value = this.hover;
    const cols = CORE + SPREAD * 2, rows = ROWS + PAD * 2;
    const cx = Math.round(x * v.u) + (CORE / 2 + 1) * cell, cy = Math.round(y * v.u) + (ROWS / 2) * cell;
    v.placeFlat(this.quad, cx, cy, cols * cell, rows * cell);
    this.label.place(v, cx, cy, cell * 1.75, clamp01((build - 0.75) * 5), true);
    const s = 1 / v.dpr, w = (CORE + 4) * cell, h = ROWS * cell;
    return { left: (cx - w / 2) * s, top: (cy - h / 2) * s, width: w * s, height: h * s };
  }
}
