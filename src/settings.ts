import type { SwipeStyle } from './renderer'
import { Spring } from './spring'

export type YearStyle = 'naglowek' | 'os' | 'beben'
export interface Settings { swipe: SwipeStyle; axis: 'poziomo' | 'pionowo'; yearOn: boolean; year: YearStyle; together: boolean }

const KEY = 'bigos'
export const settings: Settings = { swipe: 'karty', axis: 'poziomo', yearOn: true, year: 'naglowek', together: true }
try {
  const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}')
  if (['karty', 'rozmycie'].includes(saved.swipe)) settings.swipe = saved.swipe
  if (['poziomo', 'pionowo'].includes(saved.axis)) settings.axis = saved.axis
  if (['naglowek', 'os', 'beben'].includes(saved.year)) settings.year = saved.year
  if (typeof saved.yearOn === 'boolean') settings.yearOn = saved.yearOn
  if (typeof saved.together === 'boolean') settings.together = saved.together
} catch { /* defaults stand */ }

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

export class Panel {
  open = false
  // Width leads and height follows, so the button stretches like a drop before it fills out.
  private wide = new Spring(0, 0, 0.42, 0.8)
  private tall = new Spring(0, 0, 0.5, 0.84)
  private glass = $('glass')
  private menu = $<HTMLFormElement>('menu')
  private toggle = $<HTMLButtonElement>('toggle')

  constructor(private wake: () => void, onChange: (key: keyof Settings) => void) {
    this.toggle.addEventListener('click', () => this.set(!this.open))
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.open) { this.set(false); this.toggle.focus() }
    })
    const field = (name: string) => this.menu.elements.namedItem(name)
    ;(field('swipe') as RadioNodeList).value = settings.swipe
    ;(field('axis') as RadioNodeList).value = settings.axis
    ;(field('year') as RadioNodeList).value = settings.year
    ;(field('yearOn') as HTMLInputElement).checked = settings.yearOn
    ;(field('together') as HTMLInputElement).checked = settings.together
    const sync = () => {
      $('yearStyles').classList.toggle('off', !settings.yearOn)
      $('yearStyles').inert = !settings.yearOn
    }
    sync()
    this.menu.addEventListener('change', (e) => {
      const el = e.target as HTMLInputElement
      const key = el.name as keyof Settings
      Object.assign(settings, { [key]: el.type === 'checkbox' ? el.checked : el.value })
      try { localStorage.setItem(KEY, JSON.stringify(settings)) } catch { /* private window */ }
      sync()
      onChange(key)
    })
    this.menu.addEventListener('submit', (e) => e.preventDefault())
    this.render()
  }

  set(open: boolean) {
    if (open === this.open) return
    this.open = open
    this.wide.target = this.tall.target = open ? 1 : 0
    this.glass.classList.toggle('open', open)
    this.toggle.setAttribute('aria-expanded', String(open))
    this.toggle.setAttribute('aria-label', open ? 'Zamknij ustawienia' : 'Ustawienia')
    this.menu.inert = !open
    this.wake()
  }

  /** Returns true while still moving. */
  step(dt: number, reduced: boolean) {
    if (this.wide.still && this.tall.still) return false
    if (reduced) for (const s of [this.wide, this.tall]) { s.x = s.target; s.v = 0 }
    this.wide.step(dt)
    this.tall.step(dt)
    this.render()
    return true
  }

  render() {
    const cs = getComputedStyle(this.glass)
    const top = parseFloat(cs.top) || 12, right = parseFloat(cs.right) || 16
    const w = Math.min(300, innerWidth - 84)
    const h = innerHeight - top - Math.max(right, 16)
    const a = this.wide.x, b = this.tall.x
    this.glass.style.width = `${44 + (w - 44) * a}px`
    this.glass.style.height = `${44 + (h - 44) * b}px`
    this.glass.style.borderRadius = `${22 + 10 * Math.min(1, Math.max(0, b))}px`
    this.glass.style.backgroundColor = `rgb(30 26 23 / ${0.4 + 0.24 * Math.min(1, Math.max(0, a))})`
    const shown = Math.min(1, Math.max(0, (Math.min(a, b) - 0.35) / 0.55))
    this.menu.style.width = `${w}px`
    this.menu.style.opacity = String(shown)
    this.menu.style.filter = shown < 1 ? `blur(${(1 - shown) * 10}px)` : ''
    this.menu.style.transform = `scale(${0.94 + 0.06 * shown})`
    this.menu.style.transformOrigin = '100% 0'
  }
}
