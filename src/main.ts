import './style.css'
import { attachPad, thud, tick, trackFinger } from './haptics'
import { PHOTOS } from './photos'
import { Renderer } from './renderer'
import { Panel, settings } from './settings'
import { Spring } from './spring'
import { axisInverse, axisLength, buildYears, measureYears, drawDrum, drawHeadline, drawTimeline, yearAt } from './year'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const ease = (v: number) => { const t = clamp(v); return t * t * (3 - 2 * t) }

const stage = $('stage')
const canvas = $<HTMLCanvasElement>('view')
const scrim = $('scrim')
const under = $('under')
const slider = $<HTMLInputElement>('slider')
const calm = matchMedia('(prefers-reduced-motion: reduce)')

const HEADLINE_MS = 2400
const FAREWELL_MS = 2600
const HELD = 0.2 // position past the end at which the farewell is fully uncovered

const pos = new Spring(0, 0, 0.44, 1)
const headline = new Spring(0, 0, 0.7, 1)
const controls = new Spring(0, 0, 0.5, 1)

const lastPhoto = () => (settings.together ? PHOTOS.length - 1 : PHOTOS.length - 2)
const vertical = () => settings.axis === 'pionowo'
/** Pixels the last photo has to move to clear the farewell. */
let uncover = 200
function measureFarewell() {
  under.classList.toggle('vertical', vertical())
  const r = $('farewell').getBoundingClientRect()
  uncover = vertical() ? r.height : r.width
}
let ready = false
let hideAt = 0
let releaseAt = 0
let saying = false
let announced = -1
let nudges: { at: number; to: number }[] = []

const renderer = new Renderer(canvas, () => wake())
const panel = new Panel(() => wake(), (key) => {
  tick()
  if (key === 'axis') measureFarewell()
  if (key === 'swipe' || key === 'axis') demo()
  if (key === 'together' && Math.round(pos.target) > lastPhoto()) go(lastPhoto())
  if (key === 'yearOn' || key === 'year') showYear()
  slider.max = String(lastPhoto())
  wake()
})
buildYears()
attachPad($<HTMLInputElement>('pad'))
slider.max = String(lastPhoto())

// Frame loop: runs only while something moves.

let quality = 1
let slow = 0
const resting: number[] = []
/** The screen's own pace, learned from frames where nothing is drawn. */
function learnPace(ms: number) {
  if (ms > 5 && ms < 40 && resting.push(ms) > 24) resting.shift()
}
/** Weak phones get slightly fewer pixels instead of dropped frames. */
function watchPace(ms: number) {
  if (resting.length < 12) return
  const pace = [...resting].sort((x, y) => x - y)[resting.length >> 1]
  slow = ms > pace * 1.6 ? slow + 1 : Math.max(0, slow - 0.15)
  if (slow > 8 && quality > 0.6) {
    slow = 0
    quality *= 0.82
    resizeDue = true
  }
}
let resizeDue = false

let raf = 0
let before = 0
let dirty = true
function wake() {
  dirty = true
  if (!raf) { before = performance.now(); raf = requestAnimationFrame(frame) }
}

function frame(time: number) {
  raf = 0
  const dt = clamp((time - before) / 1000, 0.001, 0.05)
  if ((drag || !pos.still) && time - before < 100) watchPace(time - before)
  else if (!dirty) learnPace(time - before)
  before = time
  const last = lastPhoto()
  // Changing size mid-swipe would itself cost a frame.
  if (resizeDue && !drag && pos.still) { resizeDue = false; resize() }

  while (nudges.length && time >= nudges[0].at) pos.target = nudges.shift()!.to
  if (saying && time > releaseAt && !drag) endFarewell()
  // Judged before the step, so the frame that lands exactly on the photo is drawn too.
  const moving = !!drag || !pos.still
  if (!drag) pos.step(dt)

  const p = pos.x
  const bye = Math.max(0, p - last) / HELD

  const serif = settings.yearOn && settings.year === 'naglowek'
  if (drag || !pos.still) hideAt = Math.max(hideAt, time + HEADLINE_MS)
  headline.target = ready && serif && time < hideAt ? 1 : 0
  headline.response = headline.target ? 0.45 : 1.1
  controls.target = ready && settings.yearOn && !serif ? 1 : 0
  const animating = [headline, controls].filter((s) => !s.still)
  animating.forEach((s) => s.step(dt))
  const panelMoving = panel.step(dt, calm.matches)

  if (dirty || moving || animating.length) {
    dirty = false
    renderer.reduced = calm.matches
    renderer.draw(p, last, settings.swipe, vertical(), bye * uncover * (canvas.height / stage.clientHeight))
    under.style.visibility = bye > 0 ? 'visible' : 'hidden'
    const stay = 1 - ease(bye * 3)
    const h = headline.x * stay
    const c = controls.x * stay
    drawHeadline(p, clamp(h))
    drawTimeline(p, last, settings.year === 'os' ? clamp(c) : 0)
    drawDrum(p, settings.year === 'beben' ? clamp(c) : 0)
    scrim.style.opacity = String(clamp(Math.max(h, c)))
  }
  if (!drag && !nudges.length && Math.abs(pos.x - pos.target) < 0.02) announce()

  const waiting = nudges.length || saying || (serif && time < hideAt)
  if (drag || !pos.still || animating.length || panelMoving || waiting || dirty) raf = requestAnimationFrame(frame)
}

function announce() {
  const i = clamp(Math.round(pos.x), 0, lastPhoto())
  if (i === announced) return
  announced = i
  const text = `Wigilia ${PHOTOS[i].year}`
  canvas.setAttribute('aria-label', text)
  slider.value = String(i)
  slider.setAttribute('aria-valuetext', String(PHOTOS[i].year))
  $('live').textContent = text
}

const showYear = () => { hideAt = performance.now() + HEADLINE_MS }

function go(i: number) {
  nudges = []
  saying = false
  pos.response = 0.44
  pos.target = clamp(i, 0, lastPhoto())
  showYear()
  wake()
}

function farewell() {
  nudges = []
  saying = true
  releaseAt = performance.now() + FAREWELL_MS
  pos.target = lastPhoto() + HELD
  $('live').textContent = 'Do zobaczenia w 2027'
  announced = -1
  wake()
}

function endFarewell() {
  saying = false
  pos.response = 0.6
  pos.target = lastPhoto()
  hideAt = 0
}

function step(dir: number) {
  const base = Math.round(clamp(pos.target, 0, lastPhoto()))
  if (dir > 0 && base === lastPhoto()) { if (!saying) { thud(); farewell() } return }
  if (base + dir >= 0) tick()
  go(base + dir)
}

/** Shows a newly picked transition by leaning into it and back. */
function demo() {
  if (calm.matches) return
  const base = Math.round(clamp(pos.target, 0, lastPhoto()))
  const to = base === lastPhoto() ? base - 0.5 : base + 0.5
  const now = performance.now()
  saying = false
  pos.response = 0.7
  nudges = [{ at: now + 60, to }, { at: now + 820, to: base }]
}

// Dragging

interface Drag {
  id: number
  mode: 'photo' | 'axis' | 'drum'
  /** False until the finger has shown which way it is going. */
  decided: boolean
  x: number
  y: number
  from: number
  base: number
  committed: number
  /** The pull started with the last photo already at rest, so it may say goodbye. */
  locked: boolean
  thudded: boolean
  /** Pull already spent when the finger catches the photo while it is held open. */
  spent: number
  velocity: number
  last: number
  lastT: number
}
let drag: Drag | null = null

/** The further you pull, the less it gives. */
const rubber = (x: number, limit: number) => (x * 0.5 * limit) / (limit + 0.5 * x)
const heavy = (x: number) => (0.62 * x) / (1 + 0.35 * x)
const heavyInverse = (y: number) => y / (0.62 - 0.35 * y)
/** Finger travel, in pixels, that counts as one photo. */
const stroke = () => Math.min(innerWidth, innerHeight * 0.75) * (vertical() ? 1.15 : 1)

const zone = (id: string, e: PointerEvent, pad: number) => {
  const r = $(id).getBoundingClientRect()
  return e.clientX > r.left - pad && e.clientX < r.right + pad && e.clientY > r.top - 12
}

stage.addEventListener('pointerdown', (e) => {
  if (drag || !e.isPrimary || (e.pointerType === 'mouse' && e.button)) return
  if (panel.open) { panel.set(false); return }
  if (!ready) return
  const last = lastPhoto()
  const base = Math.round(clamp(pos.target, 0, last))
  let mode: Drag['mode'] = 'photo'
  if (settings.yearOn && settings.year === 'os' && zone('timeline', e, 24)) mode = 'axis'
  if (settings.yearOn && settings.year === 'beben' && zone('drum', e, 0) && Math.abs(e.clientX - innerWidth / 2) < 80) mode = 'drum'
  const open = pos.x - last > 0.02 ? (pos.x - last) / HELD : 0
  nudges = []
  drag = {
    id: e.pointerId, mode, decided: false, x: e.clientX, y: e.clientY, from: pos.x, base, committed: base,
    locked: base === last && pos.x > last - 0.02, thudded: open > 0.4,
    spent: open ? heavyInverse(Math.min(1.2, (open * uncover) / stroke())) : 0,
    velocity: 0, last: vertical() ? e.clientY : e.clientX, lastT: e.timeStamp,
  }
  saying = false
  pos.v = 0
  if (e.pointerType === 'mouse') stage.setPointerCapture(e.pointerId)
  else trackFinger(e.clientX)
  stage.classList.add('held')
  wake()
})

function commit(to: number) {
  if (!drag || to === drag.committed) return
  drag.committed = to
  tick()
}

/**
 * A swipe only counts along its own direction: the drum turns up and down, the timeline runs
 * sideways, and photos follow the chosen direction. Anything across it is let go.
 */
function decide(d: Drag, e: PointerEvent) {
  const dx = Math.abs(e.clientX - d.x), dy = Math.abs(e.clientY - d.y)
  if (Math.max(dx, dy) < 6) return false
  const upright = dy > dx
  if (d.mode !== 'photo' && upright !== (d.mode === 'drum')) d.mode = 'photo'
  if (d.mode === 'photo' && upright !== vertical()) {
    drag = null
    stage.classList.remove('held')
    if (!pos.still || pos.x !== d.base) go(d.base)
    return false
  }
  d.decided = true
  // Start from here, so the photo does not jump by the distance spent deciding.
  d.x = e.clientX
  d.y = e.clientY
  d.last = vertical() ? e.clientY : e.clientX
  d.lastT = e.timeStamp
  return true
}

addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return
  if (e.pointerType !== 'mouse') trackFinger(e.clientX)
  if (!drag.decided && !decide(drag, e)) return
  const last = lastPhoto()
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y

  if (drag.mode === 'axis') {
    const r = $('timeline').getBoundingClientRect()
    pos.x = clamp(axisInverse(clamp((e.clientX - r.left) / r.width) * axisLength(last)), 0, last)
    commit(Math.round(pos.x))
    return
  }
  if (drag.mode === 'drum') {
    const y = yearAt(drag.from) - dy / 36
    const target = y < 0 ? -rubber(-y, 0.5) : y > 6 ? Math.min(last, Math.max(6, drag.from)) : y
    pos.x += (target - pos.x) * 0.55
    commit(Math.round(clamp(target, 0, last)))
    return
  }

  const at = vertical() ? e.clientY : e.clientX
  const width = stroke()
  const pull = -(vertical() ? dy : dx) / width + drag.spent
  const from = drag.spent ? last : drag.from
  const dt = Math.max(1, e.timeStamp - drag.lastT) / 1000
  drag.velocity += (-(at - drag.last) / width / dt - drag.velocity) * 0.45
  drag.last = at
  drag.lastT = e.timeStamp

  let p = clamp(from + pull, drag.base - 1, drag.base + 1)
  if (p < 0) p = -rubber(-(from + pull), 0.32)
  if (p > last) {
    const x = from + pull - last
    p = last + (drag.locked ? (heavy(x) * width * HELD) / uncover : rubber(x, 0.03))
  }
  pos.x = p

  const dir = Math.sign(pull)
  const next = drag.base + dir
  const far = Math.abs(pull)
  const quick = far > 0.05 && Math.sign(drag.velocity) === dir && Math.abs(drag.velocity) > 0.7
  if (next >= 0 && next <= last && (far > 0.3 || quick)) commit(next)
  else if (far < 0.12) commit(drag.base)

  const past = p - last
  if (drag.locked && !drag.thudded && past > HELD * 0.4) { drag.thudded = true; thud() }
  if (drag.thudded && past < HELD * 0.25) drag.thudded = false
})

function release(e: PointerEvent) {
  if (!drag || e.pointerId !== drag.id) return
  const d = drag
  drag = null
  stage.classList.remove('held')
  if (e.timeStamp - d.lastT > 90) d.velocity = 0
  // A tap, or a pull back, lets the held photo close again.
  const closing = d.spent > 0 && (vertical() ? d.y - e.clientY : d.x - e.clientX) < 8
  if (d.thudded && !closing && e.type === 'pointerup') { farewell(); return }
  let to = d.committed
  // A flick back the other way cancels the change.
  if (d.mode === 'photo' && to !== d.base && (d.velocity * (to - d.base) < -0.8 || e.type === 'pointercancel')) to = d.base
  go(to)
  pos.v = d.mode === 'photo' && pos.x >= 0 && pos.x <= lastPhoto() ? clamp(d.velocity, -5, 5) : 0
  // Do not let momentum carry past the photo it is heading for.
  if (pos.v * (pos.target - pos.x) < 0) pos.v *= 0.3
}
addEventListener('pointerup', release)
addEventListener('pointercancel', release)

// Trackpad, keyboard and assistive tech

let wheelLock = 0
let wheelSum = 0
stage.addEventListener('wheel', (e) => {
  e.preventDefault()
  if (panel.open || !ready) return
  const now = e.timeStamp
  const upright = Math.abs(e.deltaY) > Math.abs(e.deltaX)
  const d = upright ? e.deltaY : e.deltaX
  if (now < wheelLock) { wheelLock = Math.max(wheelLock, now + 90); return }
  if (upright !== vertical()) { wheelSum = 0; return }
  wheelSum += d
  if (Math.abs(wheelSum) > 40) { step(Math.sign(wheelSum)); wheelSum = 0; wheelLock = now + 380 }
}, { passive: false })

addEventListener('keydown', (e) => {
  if (panel.open || e.target === slider || !ready) return
  if (e.key === (vertical() ? 'ArrowDown' : 'ArrowRight')) step(1)
  if (e.key === (vertical() ? 'ArrowUp' : 'ArrowLeft')) step(-1)
})
slider.addEventListener('input', () => { tick(); go(+slider.value) })
addEventListener('contextmenu', (e) => e.preventDefault())

// Size and loading

function resize() {
  const ratio = Math.min(devicePixelRatio || 1, 2.5) * quality
  canvas.width = Math.round(stage.clientWidth * ratio)
  canvas.height = Math.round(stage.clientHeight * ratio)
  panel.measure()
  measureYears()
  measureFarewell()
  wake()
}
new ResizeObserver(resize).observe(stage)
void document.fonts.ready.then(() => { measureFarewell(); wake() })

async function fetchPhoto(i: number) {
  const res = await fetch(`./photos/${PHOTOS[i].file}.webp`)
  if (!res.ok) throw new Error(`photo ${i}: ${res.status}`)
  // Decodes off the main thread.
  return createImageBitmap(await res.blob())
}

const idle = () => new Promise<void>((done) => {
  const check = () => (drag || !pos.still || nudges.length ? setTimeout(check, 60) : requestAnimationFrame(() => done()))
  check()
})

async function start() {
  const bitmaps = PHOTOS.map((_, i) => fetchPhoto(i))
  bitmaps.forEach((b) => b.catch(() => {}))
  for (let i = 0; i < PHOTOS.length; i++) {
    const bmp = await bitmaps[i].catch(() => new Promise<ImageBitmap>((done) => {
      const retry = () => setTimeout(() => fetchPhoto(i).then(done, retry), 1500)
      retry()
    }))
    // Sending a photo to the GPU costs a frame, so wait for a still moment unless it is needed now.
    if (ready && i > Math.ceil(pos.x) + 1) await idle()
    renderer.upload(i, bmp)
    renderer.warm(i)
    if (i === 1) {
      ready = true
      document.body.classList.add('ready')
      showYear()
    }
    wake()
  }
}
void start()

if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol === 'https:' && location.hostname !== 'localhost') {
  void navigator.serviceWorker.register('./sw.js')
}
