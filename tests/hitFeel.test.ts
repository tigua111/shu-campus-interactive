import { describe, expect, it } from 'vitest'
import { HIT_FEEL, chargeAmount, crossedHitFrame, strikePlan } from '../src/campus/hitFeel'

describe('hit feel timing', () => {
  it('keeps a short tap as a quick strike', () => {
    const plan = strikePlan(0.04)
    expect(plan.charged).toBe(false)
    expect(plan.charge).toBeCloseTo(0.04 / HIT_FEEL.fullChargeSeconds)
    expect(plan.duration).toBe(HIT_FEEL.quickDurationSeconds)
    expect(plan.hitAt).toBe(HIT_FEEL.quickHitAt)
  })

  it('turns a held press into a charged strike', () => {
    const plan = strikePlan(HIT_FEEL.fullChargeSeconds)
    expect(plan.charged).toBe(true)
    expect(plan.charge).toBe(1)
    expect(plan.duration).toBeGreaterThan(HIT_FEEL.quickDurationSeconds)
    expect(plan.hitAt).toBe(HIT_FEEL.chargedHitAt)
  })

  it('clamps charge and detects the hit frame once', () => {
    expect(chargeAmount(-1)).toBe(0)
    expect(chargeAmount(Infinity)).toBe(0)
    expect(chargeAmount(HIT_FEEL.fullChargeSeconds * 2)).toBe(1)
    expect(crossedHitFrame(0.39, 0.41, HIT_FEEL.quickHitAt)).toBe(true)
    expect(crossedHitFrame(0.4, 0.41, HIT_FEEL.quickHitAt)).toBe(false)
  })
})
