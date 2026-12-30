export const HIT_FEEL = {
  /** Hold duration at which the strike reaches a full charge. */
  fullChargeSeconds: 0.22,
  /** Short tap: quick forward punch. */
  quickDurationSeconds: 0.34,
  /** Held punch: slightly slower wind-up, with a clearer hit frame. */
  chargedDurationSeconds: 0.46,
  quickHitAt: 0.4,
  chargedHitAt: 0.48,
  hitStopSeconds: 0.055,
  recoilSeconds: 0.14,
} as const

export interface StrikePlan {
  charge: number
  charged: boolean
  duration: number
  hitAt: number
}

export function chargeAmount(seconds: number): number {
  if (!Number.isFinite(seconds)) return 0
  return Math.max(0, Math.min(1, seconds / HIT_FEEL.fullChargeSeconds))
}

export function strikePlan(seconds: number): StrikePlan {
  const charge = chargeAmount(seconds)
  const charged = charge >= 0.65
  return {
    charge,
    charged,
    duration: charged ? HIT_FEEL.chargedDurationSeconds : HIT_FEEL.quickDurationSeconds,
    hitAt: charged ? HIT_FEEL.chargedHitAt : HIT_FEEL.quickHitAt,
  }
}

export function crossedHitFrame(previous: number, current: number, hitAt: number): boolean {
  return previous < hitAt && current >= hitAt
}
