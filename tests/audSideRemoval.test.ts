import { expect, it } from 'vitest'
import { Scene } from 'three'
import { builtRails } from '../src/campus/builtRails'
import { audRails } from '../src/campus/audWay'
import { surveyRails } from '../src/campus/surveyRails'
import { RailIndex } from '../src/campus/railCollision'
import { groundHeight, stairPartAt, walkHeight } from '../src/campus/data'
import { isWalkable, resample, resolveMove } from '../src/campus/geometry'

it('西北側舊梯、平台和橋下全部恢復為可通行的廣場', () => {
  const rails = new RailIndex([...builtRails(new Scene()), ...audRails, ...surveyRails.east])
  let p = { x: 87, z: -47.5 }
  for (const q of resample([p, { x: 98, z: -47.5 }, { x: 98, z: -43 }, { x: 102, z: -43 }, { x: 98, z: -43 }, { x: 98, z: -51 }], .14)) {
    const y = groundHeight(q.x, q.z)
    expect(stairPartAt(q.x, q.z)).toBeNull()
    expect(walkHeight(q.x, q.z, y + 4)).toBeCloseTo(y)
    expect(isWalkable(q)).toBe(true)
    const stepped = resolveMove(p, rails.move(p, q, y), .9, [], undefined, y)
    expect(Math.hypot(stepped.x - q.x, stepped.z - q.z)).toBeLessThan(.001)
    p = stepped
  }
  expect(walkHeight(119, -45.8)).toBeGreaterThan(walkHeight(101, -53.95) + 2)
})
