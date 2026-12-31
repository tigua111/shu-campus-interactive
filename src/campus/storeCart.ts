import { lang } from '../i18n'

export const local = (tw: string, cn: string, en: string, ja: string) => ({ 'zh-TW': tw, 'zh-CN': cn, en, ja }[lang])
export const SHELF_GOODS = [
  { name: local('礦泉水','矿泉水','Mineral water','ミネラルウォーター'), price: 20 },
  { name: local('無糖綠茶','无糖绿茶','Green tea','緑茶'), price: 25 },
  { name: local('鮮乳','鲜奶','Milk','牛乳'), price: 35 },
  { name: local('罐裝咖啡','罐装咖啡','Canned coffee','缶コーヒー'), price: 30 },
  { name: local('鮪魚飯糰','金枪鱼饭团','Tuna rice ball','ツナおにぎり'), price: 35 },
  { name: local('豚骨杯麵','豚骨杯面','Tonkotsu noodles','豚骨ラーメン'), price: 49 },
  { name: local('洋芋片','薯片','Potato chips','ポテトチップス'), price: 39 },
  { name: local('巧克力','巧克力','Chocolate','チョコレート'), price: 29 },
] as const

export const GOODS = [
  ...SHELF_GOODS,
  { name: local('珍珠奶茶','珍珠奶茶','Bubble milk tea','タピオカミルクティー'), price: 55 },
  { name: local('檸檬青茶','柠檬青茶','Lemon oolong','レモン青茶'), price: 45 },
  { name: local('冬瓜鮮奶','冬瓜鲜奶','Winter melon milk','冬瓜ミルク'), price: 60 },
] as const
export const isDrink = (sku: number) => sku < 4 || sku >= SHELF_GOODS.length

/** Per-run game money. Each item belongs to a specific position on a shelf. */
export class StoreCart {
  cash = 500
  readonly pending: number[] = []
  readonly owned: number[] = []
  constructor(readonly slots: readonly { sku: number }[], private show: (id: number, visible: boolean) => void,
    readonly absent = new Set<number>()) {}
  // Baskets share only the actual stock, never the wallet, receipt or carried items.
  newCustomer() { return new StoreCart(this.slots, this.show, this.absent) }
  restock(id: number) {
    if (this.absent.delete(id)) this.show(id, true)
  }
  product(id: number) { return GOODS[this.slots[id].sku] }
  get total() { return this.pending.reduce((amount, id) => amount + this.product(id).price, 0) }
  get held() {
    const id = this.pending.at(-1)
    return id === undefined ? this.owned.at(-1) ?? null : this.slots[id].sku
  }
  buyDrink(sku: number) {
    if (!Number.isInteger(sku) || sku < SHELF_GOODS.length || !GOODS[sku] || this.pending.length || this.cash < GOODS[sku].price) return false
    this.cash -= GOODS[sku].price
    this.owned.push(sku)
    return true
  }
  useHeld() { return this.pending.length ? undefined : this.owned.pop() }
  cycle() {
    if (this.pending.length || this.owned.length < 2) return false
    this.owned.unshift(this.owned.pop()!)
    return true
  }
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
