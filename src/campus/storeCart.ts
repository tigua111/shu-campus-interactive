import { lang } from '../i18n'

export const local = (tw: string, cn: string, en: string, ja: string) => ({ 'zh-TW': tw, 'zh-CN': cn, en, ja }[lang])
export const GOODS = [
  { name: local('礦泉水','矿泉水','Mineral water','ミネラルウォーター'), price: 20 },
  { name: local('無糖綠茶','无糖绿茶','Green tea','緑茶'), price: 25 },
  { name: local('鮮乳','鲜奶','Milk','牛乳'), price: 35 },
  { name: local('罐裝咖啡','罐装咖啡','Canned coffee','缶コーヒー'), price: 30 },
  { name: local('鮪魚飯糰','金枪鱼饭团','Tuna rice ball','ツナおにぎり'), price: 35 },
  { name: local('豚骨杯麵','豚骨杯面','Tonkotsu noodles','豚骨ラーメン'), price: 49 },
  { name: local('洋芋片','薯片','Potato chips','ポテトチップス'), price: 39 },
  { name: local('巧克力','巧克力','Chocolate','チョコレート'), price: 29 },
] as const

/** Per-run game money. Each item belongs to a specific position on a shelf. */
export class StoreCart {
  cash = 500
  readonly pending: number[] = []
  readonly owned: number[] = []
  readonly absent = new Set<number>()
  constructor(readonly slots: readonly { sku: number }[], private show: (id: number, visible: boolean) => void) {}
  product(id: number) { return GOODS[this.slots[id].sku] }
  get total() { return this.pending.reduce((amount, id) => amount + this.product(id).price, 0) }
  take(id: number) {
    if (!this.slots[id] || !this.product(id) || this.absent.has(id) || this.pending.length >= 12) return false
    this.pending.push(id)
    this.absent.add(id)
    this.show(id, false)
    return true
  }
  putBack() {
    const id = this.pending.pop()
    if (id === undefined) return
    this.absent.delete(id)
    this.show(id, true)
    return this.product(id)
  }
  reclaim() { while (this.pending.length) this.putBack() }
  pay() {
    const cost = this.total
    if (cost === 0 || cost > this.cash) return false
    this.cash -= cost
    for (const id of this.pending) this.owned.push(this.slots[id].sku)
    this.pending.length = 0
    return true
  }
}
