import { readRuns, formatRun } from '../campus/chaseRank'
import { glyph } from './phoneIcons'

type Run = { ms: number; at: number }

function stamp(at: number): string {
  try {
    return new Intl.DateTimeFormat('zh-TW', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(at)
  } catch {
    return new Date(at).toLocaleString()
  }
}

function getRuns(): Run[] {
  try {
    const runs = readRuns()
    if (!Array.isArray(runs)) return []
    return runs
      .filter(run => Number.isFinite(run?.ms) && Number.isFinite(run?.at))
      .slice(0, 10)
  } catch {
    return []
  }
}

export function mountRanks(root: HTMLElement): () => void {
  const panel = document.createElement('section')
  panel.className = 'ph-ranks'
  panel.setAttribute('aria-label', '逃跑排行榜')
  panel.innerHTML = `
    <div class="ph-ranks-intro">
      <div class="ph-ranks-icon">${glyph('timer')}</div>
      <div><p class="ph-eyebrow">LOCAL TOP 10</p><h1>店員多久抓到你？</h1></div>
    </div>
    <p class="ph-ranks-copy">從店員起跑到抓到你，撐得越久排名越高。只記錄這台裝置的前十名。</p>
    <div class="ph-ranks-list" role="list" aria-label="本機前十名"></div>
    <p class="ph-ranks-empty" hidden>目前還沒有紀錄。先跑一趟，看看你能撐多久。</p>
    <div class="ph-ranks-tip"><span>${glyph('smartphone')}</span><strong>玩法</strong><p>在 SEVEN SEVEN 拿了東西沒結帳就跑出門，店員就會追上來。被抓到才算成績，傳送離開不計分。</p></div>
  `
  const list = panel.querySelector<HTMLElement>('.ph-ranks-list')!
  const empty = panel.querySelector<HTMLElement>('.ph-ranks-empty')!
  const runs = getRuns()
  if (!runs.length) {
    empty.hidden = false
  } else {
    runs.forEach((run, index) => {
      const item = document.createElement('article')
      item.className = `ph-rank-row${index === 0 ? ' is-best' : ''}`
      item.setAttribute('role', 'listitem')
      item.innerHTML = `<span class="ph-rank-number">${String(index + 1).padStart(2, '0')}</span>
        <strong>${formatRun(run.ms)}</strong><time datetime="${new Date(run.at).toISOString()}">${stamp(run.at)}</time>`
      list.append(item)
    })
  }
  root.append(panel)
  return () => panel.remove()
}
