import { Graphics } from 'pixi.js'

const RIPPLE_LIFETIME = 460
const RIPPLE_INTERVAL = 65

interface Ripple {
  x: number
  y: number
  direction: number
  time: number
}

export class SwimWake extends Graphics {
  private ripples: Ripple[] = []
  private nextRippleAt: number[] = []

  leaveRipple(player: number, x: number, y: number, direction: number, now: number) {
    if (now < (this.nextRippleAt[player] ?? 0)) return
    this.nextRippleAt[player] = now + RIPPLE_INTERVAL
    this.ripples.push({ x, y, direction, time: now })
  }

  draw(now: number) {
    if (this.ripples.length === 0) return
    this.clear()
    this.ripples = this.ripples.filter((ripple) => now - ripple.time < RIPPLE_LIFETIME)
    for (const { x, y, direction, time } of this.ripples) {
      const age = (now - time) / RIPPLE_LIFETIME
      const forwardX = Math.cos(direction)
      const forwardY = Math.sin(direction)
      const back = 4 + age * 7
      const spread = 7 + age * 13
      const sideX = -forwardY * spread
      const sideY = forwardX * spread
      this.moveTo(x - forwardX * back - sideX, y - forwardY * back - sideY)
        .quadraticCurveTo(x + forwardX * back, y + forwardY * back, x - forwardX * back + sideX, y - forwardY * back + sideY)
        .stroke({ width: 2.2 - age, color: 0xf4fffd, alpha: 0.55 * (1 - age), cap: 'round' })
    }
  }

  reset() {
    this.ripples = []
    this.nextRippleAt = []
    this.clear()
  }
}
