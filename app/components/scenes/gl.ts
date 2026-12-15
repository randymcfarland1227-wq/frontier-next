/**
 * A very small WebGL 1 helper for the dashboard scenes: one full-screen triangle, programs built from GLSL strings,
 * render-to-texture for the still layers (painted once per size or time of day), and uniform setters.
 * WebGL 1 on purpose: it runs on every iPhone Safari and every desktop browser. No library, no assets.
 */

export type Uniform = number | [number, number] | [number, number, number] | [number, number, number, number];
export type Program = { prog: WebGLProgram; loc: Map<string, WebGLUniformLocation | null> };
export type Target = { fb: WebGLFramebuffer; tex: WebGLTexture; w: number; h: number };

const VERT = `attribute vec2 a_pos; varying vec2 v_uv; void main(){ v_uv = a_pos * .5 + .5; gl_Position = vec4(a_pos, 0., 1.); }`;

/** Shared GLSL: hashing, value noise, fbm, ridged fbm and a few colour helpers. */
export const GLSL_COMMON = `
precision highp float;
varying vec2 v_uv;
uniform vec2 u_res;     // pixels
uniform float u_time;   // seconds
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y);
}
const mat2 ROT = mat2(1.6, 1.2, -1.2, 1.6);
float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 5; i++){ v += a * noise(p); p = ROT * p; a *= .5; } return v; }
float fbm3(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 3; i++){ v += a * noise(p); p = ROT * p; a *= .5; } return v; }
float ridge(vec2 p){ float v = 0., a = .5, w = 1.; for (int i = 0; i < 5; i++){ float n = 1. - abs(noise(p) * 2. - 1.); n *= n; v += a * n * w; w = clamp(n * 1.6, 0., 1.); p = ROT * p; a *= .5; } return v; }
float sat(float x){ return clamp(x, 0., 1.); }
vec3 screen(vec3 a, vec3 b){ return 1. - (1. - a) * (1. - b); }
`;

export function makeGL(canvas: HTMLCanvasElement): WebGLRenderingContext | null {
  try {
    const gl = (canvas.getContext("webgl", { alpha: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: "low-power" }) ||
      canvas.getContext("experimental-webgl")) as WebGLRenderingContext | null;
    if (!gl) return null;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    // One triangle that covers the whole viewport.
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    return gl;
  } catch {
    return null;
  }
}

function compile(gl: WebGLRenderingContext, type: number, src: string) {
  const s = gl.createShader(type)!;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(`shader: ${log}`);
  }
  return s;
}

export function program(gl: WebGLRenderingContext, frag: string): Program {
  const prog = gl.createProgram()!;
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, GLSL_COMMON + frag));
  gl.bindAttribLocation(prog, 0, "a_pos");
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(`link: ${gl.getProgramInfoLog(prog)}`);
  return { prog, loc: new Map() };
}

function loc(gl: WebGLRenderingContext, p: Program, name: string) {
  if (!p.loc.has(name)) p.loc.set(name, gl.getUniformLocation(p.prog, name));
  return p.loc.get(name)!;
}

/** Draw the full-screen triangle with `p` into the current framebuffer. Textures bind to units in key order. */
export function draw(gl: WebGLRenderingContext, p: Program, u: Record<string, Uniform>, tex: Record<string, WebGLTexture | null> = {}) {
  gl.useProgram(p.prog);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  for (const [k, v] of Object.entries(u)) {
    const l = loc(gl, p, k);
    if (!l) continue;
    if (typeof v === "number") gl.uniform1f(l, v);
    else if (v.length === 2) gl.uniform2fv(l, v);
    else if (v.length === 3) gl.uniform3fv(l, v);
    else gl.uniform4fv(l, v);
  }
  Object.entries(tex).forEach(([k, t], i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, t);
    const l = loc(gl, p, k);
    if (l) gl.uniform1i(l, i);
  });
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

export function target(gl: WebGLRenderingContext, w: number, h: number, old?: Target | null): Target {
  if (old) {
    gl.deleteFramebuffer(old.fb);
    gl.deleteTexture(old.tex);
  }
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fb = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { fb, tex, w, h };
}

export function into(gl: WebGLRenderingContext, t: Target | null, w: number, h: number) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null);
  gl.viewport(0, 0, t ? t.w : w, t ? t.h : h);
}

export const rgb = (h: string): [number, number, number] => {
  const n = parseInt(h.replace("#", ""), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
