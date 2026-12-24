import { PHOTOS } from './photos'

const $ = (id: string) => document.getElementById(id)!
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const LAST_YEAR = 6
/** The second 2026 photo sits just past the 2026 dot. */
const TWIN = 0.42
const STEP = 23

export const yearAt = (p: number) => clamp(p, 0, LAST_YEAR)

const digits: HTMLElement[] = []
const labels: HTMLElement[] = []
const dots: HTMLElement[] = []
const items: HTMLElement[] = []
let past: HTMLElement, now: HTMLElement

function add(parent: Element, cls: string, text = '') {
  const el = document.createElement('span')
  el.className = cls
  el.textContent = text
  parent.append(el)
  return el
}

export function buildYears() {
  for (let i = 0; i <= 7; i++) digits.push(add($('digit'), '', String(i)))
  const tl = $('timeline')
  add(tl, 'line')
  past = add(tl, 'past')
  PHOTOS.forEach(() => dots.push(add(tl, 'dot')))
  now = add(tl, 'now')
  for (let i = 0; i <= LAST_YEAR; i++) {
    labels.push(add(tl, 'label', String(2020 + i)))
    items.push(add($('barrel'), '', String(2020 + i)))
  }
}

export const axisLength = (last: number) => (last > LAST_YEAR ? LAST_YEAR + TWIN : LAST_YEAR)
const axisAt = (p: number) => (p <= LAST_YEAR ? Math.max(p, 0) : LAST_YEAR + Math.min(1, p - LAST_YEAR) * TWIN)
export const axisInverse = (a: number) => (a <= LAST_YEAR ? a : LAST_YEAR + (a - LAST_YEAR) / TWIN)

/** roll goes past 2026 towards 2027 while the last photo is being pulled. */
export function drawHeadline(p: number, roll: number, farewell: number, opacity: number) {
  const y = yearAt(p) + roll
  digits.forEach((el, i) => {
    const d = i - y
    const o = clamp(1.12 - Math.abs(d) * 1.2)
    el.style.opacity = String(o)
    el.style.transform = `translateY(${d * 0.62}em)`
    el.style.filter = o > 0 && o < 1 ? `blur(${Math.min(5, Math.abs(d) * 5)}px)` : ''
  })
  const f = $('farewell').style
  f.opacity = String(farewell)
  f.transform = `translateY(${(1 - farewell) * 14}px)`
  f.filter = farewell < 1 ? `blur(${(1 - farewell) * 8}px)` : ''
  show('headline', opacity)
}

export function drawTimeline(p: number, last: number, opacity: number) {
  const el = $('timeline')
  if (opacity > 0) {
    const len = axisLength(last)
    const w = el.clientWidth
    dots.forEach((d, i) => { d.style.left = `${(axisAt(i) / len) * 100}%`; d.hidden = i > last })
    labels.forEach((l, i) => {
      l.style.left = `${(i / len) * 100}%`
      l.style.opacity = String(0.66 + 0.34 * clamp(1 - Math.abs(yearAt(p) - i)))
      l.style.fontWeight = Math.round(yearAt(p)) === i ? '600' : '400'
    })
    const a = axisAt(clamp(p, 0, last)) / len
    past.style.transform = `scaleX(${a})`
    now.style.transform = `translateX(${a * w}px)`
  }
  show('timeline', opacity)
}

export function drawDrum(p: number, opacity: number) {
  if (opacity > 0) {
    // Rubber-band the drum too, so the ends feel the same everywhere.
    const y = p < 0 ? p : yearAt(p)
    items.forEach((el, i) => {
      const a = (y - i) * STEP
      const c = Math.cos((a * Math.PI) / 180)
      el.style.transform = `translateZ(-82px) rotateX(${a}deg) translateZ(82px)`
      el.style.opacity = String(Math.abs(a) > 84 ? 0 : clamp(c ** 2.6))
    })
  }
  show('drum', opacity)
}

function show(id: string, opacity: number) {
  const s = $(id).style
  s.opacity = String(opacity)
  s.visibility = opacity > 0.002 ? 'visible' : 'hidden'
  if (id === 'headline') s.filter = opacity > 0 && opacity < 1 ? `blur(${(1 - opacity) * 8}px)` : ''
}
