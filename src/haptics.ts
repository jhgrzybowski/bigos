import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'

const native = Capacitor.isNativePlatform()
/** Safari has no vibration API, but its switch control ticks when a finger drags across it. */
export const safariSwitch = !native && 'switch' in HTMLInputElement.prototype && navigator.maxTouchPoints > 0

let pad: HTMLInputElement | null = null
let on = false
let finger: number | null = null

// The pad is five screens wide. Its thumb flips, and ticks, when the finger ends up on the
// other side of its middle, so moving the pad under the finger decides when that happens.
const PAD = 5
function place() {
  if (!pad) return
  const vw = innerWidth
  const at = finger ?? vw / 2
  const side = on ? 0.8 : 0.2
  // Before a touch the finger can land anywhere, so keep the whole screen on one side.
  pad.style.left = finger === null ? `${-(side * PAD - 0.5) * vw}px` : `${at - side * PAD * vw}px`
}

export function attachPad(el: HTMLInputElement) {
  if (!safariSwitch) { el.remove(); return }
  pad = el
  on = el.checked
  place()
  el.addEventListener('touchstart', () => { on = el.checked }, { passive: true })
  const end = () => setTimeout(() => { finger = null; on = el.checked; place() }, 60)
  el.addEventListener('touchend', end)
  el.addEventListener('touchcancel', end)
  addEventListener('resize', place)
}

/** Follow the finger so a tick can be produced at any moment of the drag. */
export function trackFinger(x: number) {
  if (!pad) return
  finger = x
  place()
}

export function tick() {
  if (native) void Haptics.impact({ style: ImpactStyle.Light })
  else if (pad) { if (finger !== null) { on = !on; place() } }
  else navigator.vibrate?.(9)
}

export function thud() {
  if (native) void Haptics.notification({ type: NotificationType.Success })
  else if (pad) tick()
  else navigator.vibrate?.([12, 60, 18])
}
