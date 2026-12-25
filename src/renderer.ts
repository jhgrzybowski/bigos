import { gridIndices, pairMesh, restFit } from './align'
import { PHOTOS } from './photos'

export type SwipeStyle = 'karty' | 'rozmycie'

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const smooth = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }

// Mesh of one photo, sliding between its own framing and its neighbour's.
const MORPH_VS = `#version 300 es
layout(location=0) in vec2 uv;
layout(location=1) in vec2 own;
layout(location=2) in vec2 near;
uniform vec3 fitOwn, fitNear;
uniform vec2 frame;
uniform float t;
out vec2 vUv;
out vec2 vPos;
void main() {
  vec2 p = mix(own * fitOwn.x + fitOwn.yz, near * fitNear.x + fitNear.yz, t) / frame;
  vUv = uv;
  vPos = p;
  gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., 0., 1.);
}`

// The incoming photo arrives behind a soft fold travelling with the finger.
const MORPH_FS = `#version 300 es
precision highp float;
uniform sampler2D tex;
uniform float fold, band, top;
uniform vec2 dir;
in vec2 vUv;
in vec2 vPos;
out vec4 o;
void main() {
  float a = top > .5 ? smoothstep(fold - band, fold + band, dot(vPos, dir)) : 1.;
  o = vec4(texture(tex, vUv).rgb, a);
}`

const QUAD_VS = `#version 300 es
layout(location=0) in vec2 q;
out vec2 vPos;
void main() {
  vPos = vec2(q.x, 1. - q.y);
  gl_Position = vec4(q * 2. - 1., 0., 1.);
}`

// Directional blur, widest at the fold, with a slight stretch like light through a turning pane.
const BLUR_FS = `#version 300 es
precision highp float;
uniform sampler2D tex;
uniform vec2 size, dir;
uniform float fold, band, amount, base;
in vec2 vPos;
out vec4 o;
float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
void main() {
  float at = dot(vPos, dir);
  float d = (at - fold) / band;
  float near = exp(-d * d * 1.6);
  float r = amount * (base + (1. - base) * near);
  float shift = -(at - fold) * near * amount * 1.1;
  const int N = 18;
  float stepUv = 2. * r / float(N);
  float lod = max(0., log2(max(1., stepUv * dot(size, dir))) + min(1., r * 24.) * .6);
  float j = noise(gl_FragCoord.xy) - .5;
  vec3 c = vec3(0.);
  float w = 0.;
  for (int i = 0; i < N; i++) {
    float k = (float(i) + .5 + j) / float(N) * 2. - 1.;
    float g = exp(-k * k * 2.2);
    vec2 p = vPos + dir * (shift + k * r);
    c += textureLod(tex, vec2(p.x, 1. - p.y), lod).rgb * g;
    w += g;
  }
  o = vec4(c / w, 1.);
}`

const CARD_VS = `#version 300 es
layout(location=0) in vec2 q;
uniform vec2 frame, view, origin, shift;
uniform vec3 fit;
uniform vec2 photo;
uniform float scale, angle;
out vec2 vUv;
out vec2 vLocal;
void main() {
  vec2 local = q * frame;
  vUv = (local - fit.yz) / fit.x / photo;
  vLocal = local - frame * .5;
  float c = cos(angle), s = sin(angle);
  vec2 p = mat2(c, s, -s, c) * (vLocal * scale) + shift + origin + frame * .5;
  gl_Position = vec4(p.x / view.x * 2. - 1., 1. - p.y / view.y * 2., 0., 1.);
}`

const CARD_FS = `#version 300 es
precision highp float;
uniform sampler2D tex;
uniform vec2 frame;
uniform float radius, scale, dim;
in vec2 vUv;
in vec2 vLocal;
out vec4 o;
void main() {
  float a = 1.;
  if (radius > .5) {
    vec2 d = abs(vLocal) - frame * .5 + radius;
    float dist = (length(max(d, 0.)) + min(max(d.x, d.y), 0.) - radius) * scale;
    a = clamp(.5 - dist, 0., 1.);
  }
  o = vec4(texture(tex, vUv).rgb * (1. - dim), a);
}`

interface Program { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }

export class Renderer {
  private gl!: WebGL2RenderingContext
  private morph!: Program
  private blur!: Program
  private card!: Program
  private quad!: WebGLVertexArrayObject
  private index!: WebGLBuffer
  private indexCount = 0
  private meshes = new Map<string, WebGLVertexArrayObject>()
  private textures: (WebGLTexture | null)[] = PHOTOS.map(() => null)
  private images: (ImageBitmap | HTMLImageElement | null)[] = PHOTOS.map(() => null)
  /** Full and half size. Once the blur is wide enough to hide it, half the pixels do the same job. */
  private scenes: ({ tex: WebGLTexture; fbo: WebGLFramebuffer; w: number; h: number } | null)[] = [null, null]
  private lost = false
  reduced = false

  constructor(private canvas: HTMLCanvasElement, private onRestore: () => void) {
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true })
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false
      this.setup()
      this.images.forEach((img, i) => img && this.upload(i, img))
      this.onRestore()
    })
    this.setup()
  }

  private program(vs: string, fs: string): Program {
    const gl = this.gl
    const p = gl.createProgram()
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      gl.attachShader(p, s)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      throw new Error(gl.getAttachedShaders(p)!.map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(p))
    }
    const u: Program['u'] = {}
    const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) ?? 0
    for (let i = 0; i < count; i++) {
      const name = gl.getActiveUniform(p, i)!.name
      u[name] = gl.getUniformLocation(p, name)
    }
    return { p, u }
  }

  private setup() {
    const gl = this.canvas.getContext('webgl2', { alpha: true, antialias: false, powerPreference: 'high-performance' })
    if (!gl) throw new Error('WebGL2 unavailable')
    this.gl = gl
    this.morph = this.program(MORPH_VS, MORPH_FS)
    this.blur = this.program(QUAD_VS, BLUR_FS)
    this.card = this.program(CARD_VS, CARD_FS)
    this.meshes.clear()
    this.textures = PHOTOS.map(() => null)
    this.scenes = [null, null]

    this.quad = gl.createVertexArray()
    gl.bindVertexArray(this.quad)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    gl.bindVertexArray(null)

    const idx = gridIndices()
    this.index = gl.createBuffer()
    this.indexCount = idx.length
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.index)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW)
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  }

  upload(i: number, img: ImageBitmap | HTMLImageElement) {
    const gl = this.gl
    this.images[i] = img
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT)
    this.textures[i] = t
  }

  has(i: number) { return !!this.textures[i] }

  /** Builds everything a swipe needs up front, so the first one is as smooth as the rest. */
  warm(i: number) {
    if (i > 0) { this.mesh(i, i - 1); this.mesh(i - 1, i) }
  }

  private mesh(self: number, other: number) {
    const key = `${self}>${other}`
    let vao = this.meshes.get(key)
    if (vao) return vao
    const gl = this.gl
    vao = gl.createVertexArray()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, pairMesh(self, other), gl.STATIC_DRAW)
    for (let a = 0; a < 3; a++) {
      gl.enableVertexAttribArray(a)
      gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 24, a * 8)
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.index)
    gl.bindVertexArray(null)
    this.meshes.set(key, vao)
    return vao
  }

  private target(slot: number, w: number, h: number) {
    const gl = this.gl
    const old = this.scenes[slot]
    if (old && old.w === w && old.h === h) return old
    if (old) { gl.deleteTexture(old.tex); gl.deleteFramebuffer(old.fbo) }
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texStorage2D(gl.TEXTURE_2D, Math.min(6, Math.floor(Math.log2(Math.max(w, h))) + 1), gl.RGBA8, w, h)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT)
    const fbo = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    return (this.scenes[slot] = { tex, fbo, w, h })
  }

  /**
   * p is the continuous position; whole numbers are photos, everything between is a transition.
   * flow is 0 for a calm swipe and 1 when photos fly by, which keeps the effect going across them.
   * away is how far, in canvas pixels, the last photo has been pulled off the farewell beneath it.
   */
  draw(p: number, last: number, style: SwipeStyle, vertical: boolean, away: number, flow: number) {
    if (this.lost) return
    const gl = this.gl
    const W = this.canvas.width, H = this.canvas.height
    const fw = Math.min(W, Math.round(H * 0.75)), ox = Math.round((W - fw) / 2)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, W, H)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    if (away > 0) this.drawAway(last, vertical, away, W, H, fw, ox)
    else if (style === 'karty') this.drawCards(p, last, vertical, W, H, fw, ox, flow)
    else this.drawBlur(p, last, vertical, H, fw, ox, flow)
  }

  private drawAway(i: number, vertical: boolean, away: number, W: number, H: number, fw: number, ox: number) {
    const gl = this.gl
    if (!this.textures[i]) return
    const { p: prog, u } = this.card
    const f = restFit(PHOTOS[i], fw, H)
    gl.useProgram(prog)
    gl.bindVertexArray(this.quad)
    gl.enable(gl.BLEND)
    gl.uniform2f(u.frame, fw, H)
    gl.uniform2f(u.view, W, H)
    gl.uniform2f(u.origin, ox, 0)
    gl.uniform3f(u.fit, f.s, f.x, f.y)
    gl.uniform2f(u.photo, PHOTOS[i].w, PHOTOS[i].h)
    gl.uniform2f(u.shift, vertical ? 0 : -away, vertical ? -away : 0)
    gl.uniform1f(u.scale, 1)
    gl.uniform1f(u.angle, 0)
    gl.uniform1f(u.radius, Math.min(Math.min(W, H) * 0.11, away * 0.5))
    gl.uniform1f(u.dim, 0)
    gl.bindTexture(gl.TEXTURE_2D, this.textures[i])
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    gl.disable(gl.BLEND)
  }

  private drawBlur(p: number, last: number, vertical: boolean, H: number, fw: number, ox: number, flow: number) {
    const gl = this.gl
    const i = clamp(Math.floor(p), 0, last)
    const n = Math.min(i + 1, last)
    const t = p > 0 && n > i ? p - i : 0
    const over = Math.min(0, p)
    const resting = t < 0.0005 && Math.abs(over) < 0.0005 && !flow
    const band = 0.62
    const fold = over < 0 ? 0 : 1 + band - t * (1 + 2 * band)

    const amount = over ? Math.min(0.16, Math.abs(over) * 0.4) : Math.max(0.1 * Math.sin(Math.PI * t) ** 0.85, 0.075 * flow)
    // Same length of streak on screen whichever way it runs.
    const strength = (this.reduced ? 0.25 : 1) * (vertical ? (fw / H) * 1.25 : 1)

    const half = amount * strength > 0.03 ? 1 : 0
    const scene = resting ? null : this.target(half, fw >> half, H >> half)
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene?.fbo ?? null)
    if (scene) gl.viewport(0, 0, scene.w, scene.h)
    else gl.viewport(ox, 0, fw, H)

    const { p: prog, u } = this.morph
    gl.useProgram(prog)
    gl.uniform2f(u.frame, fw, H)
    gl.uniform1f(u.fold, fold)
    gl.uniform1f(u.band, band)
    gl.uniform2f(u.dir, vertical ? 0 : 1, vertical ? 1 : 0)
    const partner = n > i ? n : i - 1
    const e = smooth(t)
    const layer = (self: number, other: number, k: number, top: boolean) => {
      if (!this.textures[self]) return
      const a = restFit(PHOTOS[self], fw, H), b = restFit(PHOTOS[other], fw, H)
      gl.uniform3f(u.fitOwn, a.s, a.x, a.y)
      gl.uniform3f(u.fitNear, b.s, b.x, b.y)
      gl.uniform1f(u.t, k)
      gl.uniform1f(u.top, top ? 1 : 0)
      gl.bindTexture(gl.TEXTURE_2D, this.textures[self])
      gl.bindVertexArray(this.mesh(self, other))
      gl.drawElements(gl.TRIANGLES, this.indexCount, gl.UNSIGNED_SHORT, 0)
    }
    layer(i, partner, e, false)
    if (t > 0) {
      gl.enable(gl.BLEND)
      layer(n, i, 1 - e, true)
      gl.disable(gl.BLEND)
    }
    if (!scene) return

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(ox, 0, fw, H)
    gl.bindTexture(gl.TEXTURE_2D, scene.tex)
    gl.generateMipmap(gl.TEXTURE_2D)
    const b = this.blur
    gl.useProgram(b.p)
    gl.uniform2f(b.u.size, scene.w, scene.h)
    gl.uniform2f(b.u.dir, vertical ? 0 : 1, vertical ? 1 : 0)
    gl.uniform1f(b.u.fold, fold)
    gl.uniform1f(b.u.band, band)
    gl.uniform1f(b.u.amount, amount * strength)
    gl.uniform1f(b.u.base, 0.22 + 0.6 * flow)
    gl.bindVertexArray(this.quad)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }

  private drawCards(p: number, last: number, vertical: boolean, W: number, H: number, fw: number, ox: number, flow: number) {
    const gl = this.gl
    const { p: prog, u } = this.card
    const cur = clamp(Math.floor(p), 0, last)
    const t = p < 0 ? 0 : p - cur
    // How far the pile has lifted off the screen edges.
    const lift = p < 0 ? 0 : Math.max(Math.sin(Math.PI * clamp(t)) ** 0.8, flow)
    const turn = this.reduced ? 0 : 1
    const corner = Math.min(W, H) * 0.11

    gl.useProgram(prog)
    gl.bindVertexArray(this.quad)
    gl.enable(gl.BLEND)
    gl.uniform2f(u.frame, fw, H)
    gl.uniform2f(u.view, W, H)
    gl.uniform2f(u.origin, ox, 0)

    for (let i = Math.max(0, cur - 3); i <= Math.min(last, cur + 1); i++) {
      if (!this.textures[i]) continue
      const d = p - i
      let x = 0, y = 0, scale = 1, angle = 0, dim = 0, radius = 0
      const side = i % 2 ? 1 : -1
      if (d < 0) {
        // On its way in, landing on top of the pile.
        const k = -d
        if (vertical) y = k * H * 1.08
        else {
          x = k * Math.max(fw * 1.12, fw * 0.5 + W * 0.52)
          y = Math.sin(Math.PI * Math.min(1, k)) * H * 0.012
        }
        angle = k * (vertical ? 0.09 * side : 0.11) * turn
        scale = 1 - 0.1 * (p < 0 ? k * 0.8 : lift)
        radius = corner * clamp(Math.max(k * 9, flow * 6))
      } else {
        // Settling into the pile; older cards fan out underneath.
        scale = 1 - 0.1 * lift - 0.035 * Math.min(d, 3) * lift
        // The deepest card straightens out before it leaves the pile.
        const lean = side * clamp(4 - d)
        angle = lean * 0.045 * Math.min(d, 1.6) * lift * turn
        x = -fw * ((vertical ? 0 : 0.03) * Math.min(d, 3) + 0.012 * lean * clamp(d * 4)) * lift
        y = -H * (vertical ? 0.03 : 0.016) * Math.min(d, 3) * lift
        dim = clamp(0.42 * smooth(d) + 0.1 * Math.floor(d))
        radius = corner * clamp(lift * 6)
      }
      // Fully covered cards need no drawing.
      if (d >= 1 && lift < 0.001) continue
      const f = restFit(PHOTOS[i], fw, H)
      gl.uniform3f(u.fit, f.s, f.x, f.y)
      gl.uniform2f(u.photo, PHOTOS[i].w, PHOTOS[i].h)
      gl.uniform2f(u.shift, x, y)
      gl.uniform1f(u.scale, scale)
      gl.uniform1f(u.angle, angle)
      gl.uniform1f(u.radius, radius)
      gl.uniform1f(u.dim, dim)
      gl.bindTexture(gl.TEXTURE_2D, this.textures[i])
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    }
    gl.disable(gl.BLEND)
  }
}
