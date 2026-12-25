/**
 * Two gifts as two drops of coloured liquid, drawn by one fragment shader (WebGL 1, so it works in Safari as well).
 *
 * At rest a drop is an ordinary gift card: a rounded square with its backdrop and symbols. In a hand it becomes round and gets volume,
 * and next to another drop both share one surface: the distance fields are joined with a smooth minimum, the colours flow into each other in OKLab.
 */
import { oklab } from './color';
import type { Gift } from './gifts';

export type Drop = {
  gift?: Gift;
  x: number; y: number;                   // centre
  size: number; round: number;            // side of the square and its corner radius
  wet: number;                            // 0 - a flat card, 1 - liquid
  alpha: number;
  /** Stretch along the way: a unit vector times the amount. */
  pull: [number, number];
};

const VERTEX = 'attribute vec2 at;void main(){gl_Position=vec4(at,0.,1.);}';
const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform float density, blend, above;
uniform vec4 box[2];      // centre, half of the side, corner radius
uniform vec4 look[2];     // wet, alpha, stretch
uniform vec3 inner[2], outer[2], ink[2];
uniform sampler2D marks0, marks1;

vec2 local(vec2 p, vec4 b, vec4 l) {
  p -= b.xy;
  float e = length(l.zw);
  if (e < .001) return p;
  vec2 u = l.zw / e, v = vec2(-u.y, u.x);
  return u * dot(p, u) / (1. + e) + v * dot(p, v) * (1. + e * .62);
}
float card(vec2 p, vec4 b, vec4 l) {
  vec2 q = abs(local(p, b, l)) - b.z + b.w;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - b.w;
}
float join(float a, float b) {
  if (blend < .01) return min(a, b);
  float h = max(blend - abs(a - b), 0.) / blend;
  return min(a, b) - h * h * h * blend / 6.;
}
float field(vec2 p) { return join(look[0].y > .01 ? card(p, box[0], look[0]) : 999., look[1].y > .01 ? card(p, box[1], look[1]) : 999.); }

vec3 paint(vec2 at, vec3 a, vec3 b, vec3 c, float mark) { return mix(mix(a, b, clamp(length(at) * .735, 0., 1.)), c, mark); }
float marks(sampler2D s, vec2 at) { vec2 e = smoothstep(1., .985, abs(at)); return texture2D(s, at * .5 + .5).a * e.x * e.y; }
vec3 rgb(vec3 c) {
  vec3 q = vec3(c.x + .3963377774 * c.y + .2158037573 * c.z, c.x - .1055613458 * c.y - .0638541728 * c.z, c.x - .0894841775 * c.y - 1.291485548 * c.z);
  q = q * q * q;
  vec3 v = vec3(4.0767416621 * q.x - 3.3077115913 * q.y + .2309699292 * q.z, -1.2684380046 * q.x + 2.6097574011 * q.y - .3413193965 * q.z, -.0041960863 * q.x - .7034186147 * q.y + 1.707614701 * q.z);
  v = clamp(v, 0., 1.);
  return mix(v * 12.92, 1.055 * pow(v, vec3(1. / 2.4)) - .055, step(.0031308, v));
}
void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y * density - gl_FragCoord.y) / density;
  float a = card(p, box[0], look[0]), b = card(p, box[1], look[1]), d = field(p);
  float wet = max(look[0].x, look[1].x);
  if (d > 34.) { gl_FragColor = vec4(0.); return; }
  vec2 n = vec2(field(p + vec2(.5, 0.)) - field(p - vec2(.5, 0.)), field(p + vec2(0., .5)) - field(p - vec2(0., .5)));
  n /= max(length(n), .0001);

  // Whose colour is here. Liquids share a soft border, cards lie one on top of the other.
  float over = mix(clamp(a * density + .5, 0., 1.), clamp(.5 - b * density, 0., 1.), above);
  float share = mix(over, smoothstep(-13., 13., a - b), clamp(blend / 12., 0., 1.));
  if (look[1].y < .01) share = 0.;
  if (look[0].y < .01) share = 1.;
  float liquid = mix(look[0].x, look[1].x, share);

  // The rounded edge bends the picture inside, like the edge of a drop.
  float depth = max(-d, 0.), rim = 1. - clamp(depth / 17., 0., 1.);
  vec2 bent = p - n * rim * rim * 15. * liquid;
  vec2 u0 = local(bent, box[0], look[0]) / box[0].z, u1 = local(bent, box[1], look[1]) / box[1].z;
  vec3 c0 = paint(u0, inner[0], outer[0], ink[0], marks(marks0, u0)), c1 = paint(u1, inner[1], outer[1], ink[1], marks(marks1, u1));
  vec3 c = mix(c0, c1, share);

  // Light from above: a bright upper lip, a softer glow at the bottom, a little shade under the edge.
  float up = max(-n.y, 0.), down = max(n.y, 0.);
  float lip = smoothstep(2.1, .4, depth), soft = rim * rim * rim;
  c.x += liquid * (lip * (.26 * up * up + .13 * down * down + .035) + soft * (.075 * up + .045 * down) - rim * rim * .05 * (1. - lip));
  c.x += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 420.;   // hides the steps of the gradient

  float body = clamp(.5 - d * density, 0., 1.) * mix(look[0].y, look[1].y, share);
  float s = max(field(p - vec2(0., 7.)), 0.), shade = .34 * wet * exp(-s * s / 130.) * step(d, 34.) * smoothstep(34., 20., d);
  gl_FragColor = vec4(rgb(c) * body, body + shade * (1. - body));
}`;

export class Drops {
  readonly canvas = document.createElement('canvas');
  private gl: WebGLRenderingContext;
  private at: Record<string, WebGLUniformLocation | null> = {};
  private loaded: (Gift | undefined)[] = [];
  private textures: WebGLTexture[] = [];
  private density: number;

  constructor(width: number, height: number) {
    this.density = (window as any).__density || Math.min(3, Math.max(2, devicePixelRatio));
    this.canvas.width = width * this.density; this.canvas.height = height * this.density;
    this.canvas.style.cssText = `width:${width}px;height:${height}px`;
    const gl = this.gl = this.canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true })!;
    const program = gl.createProgram()!;
    for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, source); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'shader');
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program); gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, 'at');
    gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    for (const name of ['size', 'density', 'blend', 'above', 'box', 'look', 'inner', 'outer', 'ink', 'marks0', 'marks1']) this.at[name] = gl.getUniformLocation(program, name);
    gl.uniform2f(this.at.size, width, height); gl.uniform1f(this.at.density, this.density);
    gl.uniform1i(this.at.marks0, 0); gl.uniform1i(this.at.marks1, 1);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    for (let n = 0; n < 2; n++) {
      this.textures.push(gl.createTexture()!);
      gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, this.textures[n]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    }
  }

  private load(n: number, gift?: Gift) {
    if (!gift || this.loaded[n] === gift) return;
    this.loaded[n] = gift;
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + n);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, gift.marks!);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** blend - how far, in pixels, the drops reach for each other. above - which of two cards lies on top when they do not mix. */
  draw(drops: [Drop, Drop], blend: number, above: 0 | 1) {
    const gl = this.gl, flat = (f: (d: Drop) => number[]) => drops.flatMap(f);
    drops.forEach((d, n) => this.load(n, d.gift));
    const tone = (key: 'center' | 'edge' | 'pattern') => flat((d) => (d.gift ? oklab(d.gift.backdrop[key]) : [0, 0, 0]));
    gl.uniform4fv(this.at.box, flat((d) => [d.x, d.y, Math.max(d.size / 2, 0.5), Math.min(d.round, d.size / 2)]));
    gl.uniform4fv(this.at.look, flat((d) => [d.wet, d.gift ? d.alpha : 0, ...d.pull]));
    gl.uniform3fv(this.at.inner, tone('center')); gl.uniform3fv(this.at.outer, tone('edge')); gl.uniform3fv(this.at.ink, tone('pattern'));
    gl.uniform1f(this.at.blend, blend); gl.uniform1f(this.at.above, above);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
