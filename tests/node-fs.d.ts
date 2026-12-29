// 測試在 Node 執行，但專案沒有安裝 @types/node：只宣告測試用到的 node:fs 函式
declare module 'node:fs' {
  export function existsSync(path: string): boolean
  export function statSync(path: string): { size: number }
}
declare module 'node:child_process' {
  export function execFileSync(file: string, args: string[], options?: { stdio?: 'pipe' | 'inherit' }): unknown
}
