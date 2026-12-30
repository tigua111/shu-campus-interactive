import { describe, expect, it } from 'vitest'
import { PocketCalc, elapsedLabel, timeLabel } from '../src/ui/phoneTools'

function result(...sequence: string[]) {
  const calc = new PocketCalc()
  sequence.forEach(v => calc.press(v))
  return calc.value
}

describe('遊戲手機', () => {
  it('小數精度與重複小數點', () => expect(result('.', '1', '+', '.', '.', '2', '=')).toBe('0.3'))
  it('按鍵連續計算與修正運算符號', () => expect(result('2', '×','3', '+','−','1','=')).toBe('5'))
  it('除以零後可重新輸入', () => {
    expect(result('5','÷','0','=')).toBe('無法計算')
    expect(result('5','÷','0','=','4','×','2','=')).toBe('8')
  })
  it('支援退格、正負號與清除', () => expect(result('1','AC','7','9','⌫','±','+','1','=')).toBe('-6'))
  it('時鐘補零，碼錶以百分之一秒顯示', () => {
    expect(timeLabel(new Date(2026, 3, 1, 8, 5))).toBe('08:05')
    expect(elapsedLabel(61998)).toBe('01:01.99')
  })
})
