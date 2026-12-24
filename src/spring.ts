/** Damped spring. response is roughly the settling time in seconds, damping 1 means no overshoot. */
export class Spring {
  v = 0
  constructor(public x: number, public target = x, public response = 0.4, public damping = 1) {}
  step(dt: number) {
    const w = (2 * Math.PI) / this.response
    for (let left = dt; left > 0; left -= 0.004) {
      const h = Math.min(0.004, left)
      this.v += (w * w * (this.target - this.x) - 2 * this.damping * w * this.v) * h
      this.x += this.v * h
    }
    if (Math.abs(this.target - this.x) < 0.0004 && Math.abs(this.v) < 0.004) {
      this.x = this.target
      this.v = 0
    }
  }
  get still() { return this.x === this.target && this.v === 0 }
}
