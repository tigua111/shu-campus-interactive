import { describe, expect, it } from 'vitest'
import { climateAt, defaults, forecast, parseClimate, type ClimatePrefs } from '../src/campus/climateClock'

const minute = 60_000
const hour = 60 * minute

/** 建立台灣當地時間（UTC+08:00）對應的 Unix 毫秒。 */
function taiwanMs(year: number, month: number, day: number, localHour = 12, localMinute = 0): number {
  return Date.UTC(year, month - 1, day, localHour - 8, localMinute)
}

function prefs(overrides: Partial<ClimatePrefs> = {}): ClimatePrefs {
  return { ...defaults, ...overrides }
}

function clockMinutes(clock: string): number {
  const [hours, minutes] = clock.split(':').map(Number)
  return hours * 60 + minutes
}

describe('climateClock', () => {
  it('以台灣 UTC+08:00 計時，跨日後 clock 與 day 都前進一天', () => {
    const before = climateAt(taiwanMs(2027, 1, 1, 23, 59), prefs({ weather: 'sunny' }))
    const after = climateAt(taiwanMs(2027, 1, 2, 0, 1), prefs({ weather: 'sunny' }))

    expect(before.clock).toBe('23:59')
    expect(after.clock).toBe('00:01')
    expect(after.day).toBe(before.day + 1)
  })

  it.each([
    [2, 28, 'winter'],
    [3, 1, 'spring'],
    [5, 31, 'spring'],
    [6, 1, 'summer'],
    [8, 31, 'summer'],
    [9, 1, 'autumn'],
    [11, 30, 'autumn'],
    [12, 1, 'winter'],
  ] as const)('自動季節在 %s 月 %s 日落在 %s', (month, day, expectedSeason) => {
    expect(climateAt(taiwanMs(2027, month, day), prefs({ weather: 'sunny' })).season).toBe(expectedSeason)
  })

  it('日出預覽朝東、日落預覽朝西，且分別落在 dawn 與 dusk', () => {
    const date = taiwanMs(2027, 6, 21)
    const dawn = climateAt(date, prefs({ season: 'summer', weather: 'sunny', time: 'dawn' }))
    const dusk = climateAt(date, prefs({ season: 'summer', weather: 'sunny', time: 'dusk' }))

    expect(dawn.phase).toBe('dawn')
    expect(dusk.phase).toBe('dusk')
    expect(dawn.sun[0]).toBeGreaterThan(0)
    expect(dusk.sun[0]).toBeLessThan(0)
  })

  it('正午為白天、午夜為夜晚，夏季白晝較早開始且較晚結束', () => {
    const summerDate = taiwanMs(2027, 6, 21)
    const summerNoon = climateAt(taiwanMs(2027, 6, 21, 12), prefs({ season: 'summer', weather: 'sunny' }))
    const midnight = climateAt(taiwanMs(2027, 6, 21, 0), prefs({ season: 'summer', weather: 'sunny' }))
    const winterDawn = climateAt(taiwanMs(2027, 12, 21), prefs({ season: 'winter', weather: 'sunny', time: 'dawn' }))
    const summerDawn = climateAt(summerDate, prefs({ season: 'summer', weather: 'sunny', time: 'dawn' }))
    const winterDusk = climateAt(taiwanMs(2027, 12, 21), prefs({ season: 'winter', weather: 'sunny', time: 'dusk' }))
    const summerDusk = climateAt(summerDate, prefs({ season: 'summer', weather: 'sunny', time: 'dusk' }))

    expect(summerNoon.phase).toBe('day')
    expect(midnight.phase).toBe('night')
    expect(clockMinutes(summerDawn.clock)).toBeLessThan(clockMinutes(winterDawn.clock))
    expect(clockMinutes(summerDusk.clock)).toBeGreaterThan(clockMinutes(winterDusk.clock))
  })

  it('天氣以半小時 slot 決定，同一 slot 重算仍得到相同結果', () => {
    const base = taiwanMs(2027, 6, 21, 12)
    const climatePrefs = prefs({ season: 'summer', weather: 'auto', time: 'auto' })
    const slot = Math.floor((base + 8 * hour) / (30 * minute))

    expect(forecast(slot, 'summer')).toBe(forecast(slot, 'summer'))
    expect(climateAt(base, climatePrefs).weather).toBe(forecast(slot, 'summer'))
    expect(climateAt(base + 29 * minute + 59_999, climatePrefs).weather).toBe(forecast(slot, 'summer'))
    expect(climateAt(base + 30 * minute, climatePrefs).weather).toBe(forecast(slot + 1, 'summer'))
  })

  it('固定預覽時間不受輸入 ms 的當日時間影響，night 預覽固定為 21:00', () => {
    const fixedDay = prefs({ season: 'summer', weather: 'sunny', time: 'day' })
    const dayAtMidnight = climateAt(taiwanMs(2027, 6, 21, 0), fixedDay)
    const dayAtEvening = climateAt(taiwanMs(2027, 6, 21, 23), fixedDay)
    const dawn = climateAt(taiwanMs(2027, 6, 21, 23), prefs({ season: 'summer', weather: 'sunny', time: 'dawn' }))
    const dusk = climateAt(taiwanMs(2027, 6, 21, 0), prefs({ season: 'summer', weather: 'sunny', time: 'dusk' }))
    const night = climateAt(taiwanMs(2027, 6, 21, 12), prefs({ season: 'summer', weather: 'sunny', time: 'night' }))

    expect(dayAtEvening.clock).toBe(dayAtMidnight.clock)
    expect(dayAtMidnight.phase).toBe('day')
    expect(dawn.phase).toBe('dawn')
    expect(dusk.phase).toBe('dusk')
    expect(night.clock).toBe('21:00')
    expect(night.phase).toBe('night')
  })

  it('無效或損毀偏好欄位退回 auto，合法欄位仍保留', () => {
    expect(parseClimate(JSON.stringify({ season: 'summer', weather: 'hail', time: 'dusk' }))).toEqual({
      season: 'summer',
      weather: 'auto',
      time: 'dusk',
    })
    expect(parseClimate(JSON.stringify({ season: 'monsoon', weather: 'sunny', time: 'morning' }))).toEqual({
      season: 'auto',
      weather: 'sunny',
      time: 'auto',
    })
    expect(parseClimate('{not-json')).toEqual(defaults)
    expect(parseClimate(null)).toEqual(defaults)
  })
})
