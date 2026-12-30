import { t } from '../i18n'
import type { CampusPose, CampusRole } from './crowdActor'
import type { Stop } from './crowdNav'

export type CampusMomentKind =
  | 'classRush'
  | 'filmRush'
  | 'borrowHomework'
  | 'courseSelection'
  | 'lunchDash'
  | 'clubRecruit'

export interface CampusMomentScript {
  readonly kind: CampusMomentKind
  /** 起點只用來挑選比較像在附近的路人，真正移動仍由路網決定。 */
  readonly from: Stop
  readonly meet: Stop
  readonly finish: Stop
  readonly actors: readonly [CampusRole, CampusRole]
  readonly lines: readonly [string, string]
  readonly poses: readonly [CampusPose, CampusPose]
  readonly pace: number
  readonly talkSeconds: number
}

// 每組事件都有「前往會合點 → 交談/交換物品 → 一起離開」三段，
// 不新增骨架姿勢，手機上也只增加少量狀態判斷。
export const CAMPUS_MOMENTS: readonly CampusMomentScript[] = [
  {
    kind: 'classRush',
    from: 'entry',
    meet: 'lecture',
    finish: 'class',
    actors: ['student', 'student'],
    lines: [
      t('欸欸上課鐘都響了，你還在買早餐？'),
      t('早餐是燃料，沒它我只能遲到得很有精神。'),
    ],
    poses: ['talk', 'listen'],
    pace: 2.35,
    talkSeconds: 5.2,
  },
  {
    kind: 'filmRush',
    from: 'stage',
    meet: 'studio',
    finish: 'back',
    actors: ['filmer', 'student'],
    lines: [
      t('等一下！借過，這個鏡頭錯過就只剩下我的瀏海。'),
      t('你先跑，我幫你追焦，追不到就當紀錄片。'),
    ],
    poses: ['film', 'jog'],
    pace: 2.65,
    talkSeconds: 5.6,
  },
  {
    kind: 'borrowHomework',
    from: 'books',
    meet: 'library',
    finish: 'forum',
    actors: ['student', 'student'],
    lines: [
      t('欸，借我昨天作業看一下，我不是抄，是參考得很快。'),
      t('可以，記得把我的名字留在心裡，不要留在檔案裡。'),
    ],
    poses: ['talk', 'read'],
    pace: 1.55,
    talkSeconds: 5.8,
  },
  {
    kind: 'courseSelection',
    from: 'admin',
    meet: 'steps',
    finish: 'forum',
    actors: ['student', 'teacher'],
    lines: [
      t('選課系統又轉圈了，我的學分也跟著原地踏步。'),
      t('先按加簽，按不到就對螢幕說請多指教。'),
    ],
    poses: ['phone', 'read'],
    pace: 1.2,
    talkSeconds: 5.7,
  },
  {
    kind: 'lunchDash',
    from: 'hall',
    meet: 'club',
    finish: 'square',
    actors: ['student', 'student'],
    lines: [
      t('便當剩幾個？我願意用期末報告換排前面。'),
      t('排好，雞腿先不要跟我對看，我會心軟。'),
    ],
    poses: ['jog', 'talk'],
    pace: 2.15,
    talkSeconds: 5.1,
  },
  {
    kind: 'clubRecruit',
    from: 'square',
    meet: 'club',
    finish: 'stage',
    actors: ['filmer', 'student'],
    lines: [
      t('社團招新要三個人，現在只有海報在努力。'),
      t('那我負責站旁邊，讓海報看起來不孤單。'),
    ],
    poses: ['film', 'wave'],
    pace: 1.35,
    talkSeconds: 5.4,
  },
]

export function campusMoment(index: number): CampusMomentScript {
  return CAMPUS_MOMENTS[Math.abs(Math.trunc(index)) % CAMPUS_MOMENTS.length]!
}
