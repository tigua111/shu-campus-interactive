import { t } from '../i18n'

export type CampusZone = 'gate' | 'tunnel' | 'admin' | 'square' | 'library' | 'hall' | 'field' | 'media'
export type CampusIdentity = 'student' | 'teacher'
type CampusRole = 'student' | 'teacher' | 'runner' | 'filmer'
type ChatLine = readonly [string, string]

const CHAT_LINES: Record<CampusZone, readonly ChatLine[]> = {
  gate: [
    [t('欸，早八有點名嗎？'), t('有啊，你還答了兩次。')],
    [t('從景美跑來，算體育課嗎？'), t('不算，你還遲到。')],
  ],
  tunnel: [
    [t('山洞風這麼大，收音怎麼辦？'), t('改拍颱風特輯啊。')],
    [t('我剛剛在山洞喊了你的名字。'), t('回音都比你早回我訊息。')],
  ],
  admin: [
    [t('你器材借齊了沒？'), t('齊了，現在只缺會用的人。')],
    [t('系辦說要帶學生證。'), t('我帶學生本人，不行喔？')],
  ],
  square: [
    [t('說好圓桌見，怎麼只有我？'), t('你往後看啦，我在你背面。')],
    [t('分組報告，大家有分工嗎？'), t('有啊，四個人負責說加油。')],
  ],
  library: [
    [t('你在圖書館讀到幾點？'), t('我睡著的時候是兩點。')],
    [t('噓，有人在念書。'), t('誰啊？我想看看。')],
  ],
  hall: [
    [t('演講有算通識嗎？'), t('沒有，可是有便當。')],
    [t('你上台會緊張嗎？'), t('還好，台下都在看手機。')],
  ],
  field: [
    [t('今天跑幾圈了？'), t('找耳機兩圈，跑步半圈。')],
    [t('怎麼突然開始練長跑？'), t('我下堂課在山上。')],
  ],
  media: [
    [t('剛那顆鏡頭超美欸！'), t('真的，可惜沒按錄影。')],
    [t('檔名叫最終版，可以交了吧？'), t('等一下，老師剛上線。')],
  ],
}

// 追加台灣校園日常的隨機閒聊；放在舊索引後，舊 cue 與舊測試仍完全不變。
const EXTRA_CHAT_LINES: readonly ChatLine[] = [
  [t('你有看到我的學生證嗎？'), t('有，在你手上；它比你更早到教室。')],
  [t('報告做到第幾版了？'), t('檔名已經 final_final_真的最後版 了。')],
  [t('這堂課要分組，我們先假裝熟嗎？'), t('可以，我的專長是點頭和準時消失。')],
  [t('誰把我的傘拿走了？'), t('先別急，校園的傘都有交換學生身分。')],
  [t('你跑這麼快是要趕課還是趕人生？'), t('兩個都趕，所以水壺先替我喘。')],
  [t('借一下充電線，手機剩百分之三。'), t('可以，但它比我的期末成績還脆弱。')],
  [t('你有搶到熱門課嗎？'), t('我搶到登入頁，四年來第一次這麼接近夢想。')],
  [t('便當要不要加辣？'), t('加，辣到我忘記下午有報告就好。')],
]

const ROLE_REPLIES: Record<CampusRole, readonly string[]> = {
  student: [
    t('你也遲到喔？那我就用走的。'),
    t('你看起來好眼熟。你是不是也重修？'),
    t('我今天只花了六十塊。早餐還沒吃。'),
    t('我有排讀書計畫，排到沒空讀。'),
  ],
  teacher: [
    t('看到我不用跑，今天沒點名。'),
    t('報告我看了，封面很有進步。'),
    t('我說可以帶一張紙，沒說海報。'),
    t('你終於來了。下課。'),
  ],
  runner: [
    t('陪我跑一下，我想假裝在超車。'),
    t('我在追公車，牠沒在等我。'),
    t('等我喘完，再跟你說嗨。'),
    t('跑完這圈，珍奶就能加布丁了。'),
  ],
  filmer: [
    t('你剛剛入鏡了，明天能來補拍嗎？'),
    t('自然一點！好，重來，剛剛太自然了。'),
    t('拍完就收工。這句我講三天了。'),
    t('別動，你現在是我們的男主角。'),
  ],
}

const ZONE_INDEX: Record<CampusZone, number> = {
  gate: 0,
  tunnel: 1,
  admin: 2,
  square: 3,
  library: 4,
  hall: 5,
  field: 6,
  media: 7,
}

const CAMPUS_TEXT = {
  greet: t('打招呼'),
  hello: t('嗨，你好！'),
  sorry: t('不好意思，讓一下喔！'),
  startled: t('欸，嚇我一跳！'),
  hint: t('靠近並面向路人，按 E 或點「打招呼」；路人會聊天、閱讀、運動與拍攝。滑鼠左鍵輕點出拳、按住後放開出重拳。'),
  roleStudent: t('大學生'),
  roleTeacher: t('老師'),
  roleRunner: t('大學生・慢跑'),
  roleFilmer: t('大學生・攝影社'),
} as const

// 雙方身分決定問句和答句，避免把學生的課表或社團台詞分給老師。
const facultyTalk: Record<'teacher' | 'asks' | 'answers', ChatLine> = {
  teacher: [t('你今天也排早八？'), t('對，我現在最想退選。')],
  asks: [t('你們專題有進度了嗎？'), t('有啊老師，我們有群組了。')],
  answers: [t('老師，報告可以晚點交嗎？'), t('可以啊，明年這個時候。')],
}

export function campusChat(
  zone: CampusZone,
  variant: number,
  firstIdentity: CampusIdentity = 'student',
  secondIdentity: CampusIdentity = 'student',
): readonly [string, string] {
  if (firstIdentity === 'teacher') return secondIdentity === 'teacher' ? facultyTalk.teacher : facultyTalk.asks
  if (secondIdentity === 'teacher') return facultyTalk.answers
  const original = CHAT_LINES[zone]
  const n = Math.trunc(variant)
  return n < original.length ? original[n]! : EXTRA_CHAT_LINES[n % EXTRA_CHAT_LINES.length]!
}

export function campusReply(role: CampusRole, zone: CampusZone, variant: number): string {
  const replies = ROLE_REPLIES[role]
  return replies[(ZONE_INDEX[zone] + Math.trunc(variant)) % replies.length]!
}

export function campusText(key: keyof typeof CAMPUS_TEXT): string {
  return CAMPUS_TEXT[key]
}

const ITEM_HIT_LINES = [
  t('欸！這不是躲避球課，先把東西收好啦！'),
  t('誰的午餐飛過來了？我還沒點餐欸！'),
  t('我只是路過，不是你的投球捕手！'),
  t('命中是命中，但這球沒有學分喔！'),
] as const

export function campusItemHit(variant: number): string {
  return ITEM_HIT_LINES[Math.abs(Math.trunc(variant)) % ITEM_HIT_LINES.length]!
}
