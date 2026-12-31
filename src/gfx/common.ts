import {
  Color, Mesh, PlaneGeometry, ShaderMaterial, Vector2,
  type IUniform, type ShaderMaterialParameters,
} from 'three';
import { glyphTexture } from './glyphs';
import { paperTexture } from './paper';

/** Shared GLSL: noise, paper grain and the glyph atlas. All colours are plain sRGB. */
export const GLSL = /* glsl */ `
precision highp float;
uniform sampler2D uGlyphs,uPaper;
uniform float uTime;
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vnoise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
// Paper grain from a baked tile. p is in CSS pixels. Centred on 0.
float paper(vec2 p){ return texture2D(uPaper,p/256.).r*1.2-.6; }
// f: 0..1 inside the cell, y down.
float glyph(int id, vec2 f){ ivec2 t=ivec2(clamp(floor(f*7.),0.,6.)); return texelFetch(uGlyphs,ivec2(t.x,id*7+t.y),0).r; }
vec3 ramp3(vec3 a, vec3 b, vec3 c, float t){ return t<.5?mix(a,b,smoothstep(0.,1.,t*2.)):mix(b,c,smoothstep(0.,1.,t*2.-1.)); }
`;

/** Uniforms every material shares by reference. */
export const shared: Record<string, IUniform> = {
  uTime: { value: 0 },
  uGlyphs: { value: glyphTexture },
  uPaper: { value: paperTexture },
  /** Device pixels per CSS pixel. */
  uDpr: { value: 1 },
};

export const rgb = (hex: string) => new Color(hex);

export function material(p: ShaderMaterialParameters) {
  return new ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, ...p,
    uniforms: { ...shared, ...p.uniforms },
  });
}

const VERT = /* glsl */ `
uniform vec2 uSize;
varying vec2 vPx;
void main(){ vPx=position.xy*uSize; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;

const plane = new PlaneGeometry(1, 1);

/** A camera-facing quad whose shader works in device pixels (vPx), measured from its centre, y up. */
export function quad(fragment: string, uniforms: Record<string, IUniform>, order = 0) {
  const mat = material({
    vertexShader: VERT,
    fragmentShader: GLSL + 'varying vec2 vPx; uniform vec2 uSize; uniform float uDpr;\n' + fragment,
    uniforms: { uSize: { value: new Vector2(1, 1) }, ...uniforms },
  });
  const mesh = new Mesh(plane, mat);
  mesh.renderOrder = order;
  mesh.frustumCulled = false;
  return mesh;
}
export type Quad = ReturnType<typeof quad>;

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const easeOut = (x: number) => 1 - Math.pow(1 - clamp01(x), 4);
