import { PHOTOS, type Photo, type Pt } from './photos'

/** Uniform scale plus offset: photo pixels to frame pixels. */
export interface Fit { s: number; x: number; y: number }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Resting crop. Faces land on the same spot at the same size; the photo always covers the frame. */
export function restFit(p: Photo, fw: number, fh: number): Fit {
  const cover = Math.max(fw / p.w, fh / p.h)
  const s = Math.max(cover, (fh / 1600) * (95 / p.span))
  const wide = clamp((fw / fh - 0.5) / 0.25, 0, 1)
  return {
    s,
    x: clamp(fw * (0.51 + 0.06 * wide) - p.anchor[0] * s, fw - p.w * s, 0),
    y: clamp(fh * 0.2 - p.anchor[1] * s, fh - p.h * s, 0),
  }
}

type Warp = (x: number, y: number) => Pt

/** Thin-plate spline through matching marks: the smoothest bend that puts one kitchen onto the other. */
function thinPlate(from: Pt[], to: Pt[], stiffness = 0.004): Warp {
  const K = 1000
  const n = from.length
  const size = n + 3
  const U = (r2: number) => (r2 < 1e-9 ? 0 : 0.5 * r2 * Math.log(r2))
  const a = Array.from({ length: size }, () => new Float64Array(size + 2))
  for (let i = 0; i < n; i++) {
    const [xi, yi] = [from[i][0] / K, from[i][1] / K]
    for (let j = 0; j < n; j++) {
      a[i][j] = U((xi - from[j][0] / K) ** 2 + (yi - from[j][1] / K) ** 2) + (i === j ? stiffness : 0)
    }
    a[i][n] = a[n][i] = 1
    a[i][n + 1] = a[n + 1][i] = xi
    a[i][n + 2] = a[n + 2][i] = yi
    a[i][size] = to[i][0] / K
    a[i][size + 1] = to[i][1] / K
  }
  for (let c = 0; c < size; c++) {
    let pivot = c
    for (let r = c + 1; r < size; r++) if (Math.abs(a[r][c]) > Math.abs(a[pivot][c])) pivot = r
    ;[a[c], a[pivot]] = [a[pivot], a[c]]
    for (let r = 0; r < size; r++) {
      if (r === c) continue
      const f = a[r][c] / a[c][c]
      if (f) for (let k = c; k < size + 2; k++) a[r][k] -= f * a[c][k]
    }
  }
  const wx = a.map((row, i) => row[size] / row[i])
  const wy = a.map((row, i) => row[size + 1] / row[i])
  return (px, py) => {
    const x = px / K, y = py / K
    let ox = wx[n] + wx[n + 1] * x + wx[n + 2] * y
    let oy = wy[n] + wy[n + 1] * x + wy[n + 2] * y
    for (let i = 0; i < n; i++) {
      const u = U((x - from[i][0] / K) ** 2 + (y - from[i][1] / K) ** 2)
      ox += wx[i] * u
      oy += wy[i] * u
    }
    return [ox * K, oy * K]
  }
}

export const COLS = 28
export const ROWS = 36
/** The mesh reaches past the photo so a bent edge never uncovers the frame. */
const MARGIN = 0.4

/**
 * Per vertex: photo uv, position in the photo's own pixels, and where the same spot
 * of the kitchen sits in the neighbouring photo.
 */
export function pairMesh(self: number, other: number): Float32Array {
  const A = PHOTOS[self], B = PHOTOS[other]
  const from: Pt[] = [], to: Pt[] = []
  A.marks.forEach((m, i) => {
    const o = B.marks[i]
    if (m && o) { from.push(m); to.push(o) }
  })
  const warp = thinPlate(from, to)
  const out = new Float32Array((COLS + 1) * (ROWS + 1) * 6)
  let k = 0
  for (let r = 0; r <= ROWS; r++) {
    for (let c = 0; c <= COLS; c++) {
      const u = -MARGIN + (1 + 2 * MARGIN) * (c / COLS)
      const v = -MARGIN + (1 + 2 * MARGIN) * (r / ROWS)
      const [wx, wy] = warp(u * A.w, v * A.h)
      out.set([u, v, u * A.w, v * A.h, wx, wy], k)
      k += 6
    }
  }
  return out
}

export function gridIndices(): Uint16Array {
  const out: number[] = []
  const w = COLS + 1
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const i = r * w + c
      out.push(i, i + 1, i + w, i + 1, i + w + 1, i + w)
    }
  }
  return new Uint16Array(out)
}
