import { t } from '../i18n'

export type CampusZone = 'gate' | 'tunnel' | 'admin' | 'square' | 'library' | 'hall' | 'field' | 'media'
export type CampusIdentity = 'student' | 'teacher'
type CampusRole = 'student' | 'teacher' | 'runner' | 'filmer'
type ChatLine = readonly [string, string]

const CHAT_LINES: Record<CampusZone, readonly ChatLine[]> = {
  gate: [
    [t('早安，第一節有課嗎？'), t('有啊，差點睡過頭了。')],
    [t('你也剛到校門這邊嗎？'), t('對啊，先去教室放東西。')],
  ],
  tunnel: [
    [t('裡面訊號還好嗎？'), t('還行，我剛回完訊息。')],
    [t('你覺得這段走起來安靜嗎？'), t('對啊，講話小聲一點。')],
  ],
  admin: [
    [t('你也在找辦公室嗎？'), t('我先看通知，再決定往哪走。')],
    [t('今天事情很多嗎？'), t('有一點，處理完就能上課了。')],
  ],
  square: [
    [t('你等人等很久了嗎？'), t('還好，我順便回幾則訊息。')],
    [t('你也覺得這邊風滿大的嗎？'), t('對啊，站一下就涼快了。')],
  ],
  library: [
    [t('你也要找安靜的位置嗎？'), t('對，今天想把進度補起來。')],
    [t('這裡講話要小聲一點嗎？'), t('嗯，我們輕聲聊就好。')],
  ],
  hall: [
    [t('你也在等活動開始嗎？'), t('對啊，先找個不擋人的位置。')],
    [t('裡面現在方便進去嗎？'), t('可以，慢慢走就好。')],
  ],
  field: [
    [t('今天要跑幾圈啊？'), t('先熱身，等等看狀態。')],
    [t('你也來操場透氣嗎？'), t('對啊，坐一下再回去做事。')],
  ],
  media: [
    [t('你們是在拍作業嗎？'), t('對啊，補一個簡單畫面。')],
    [t('這個角度拍起來可以嗎？'), t('可以，先拍一版看看。')],
  ],
}

const ROLE_REPLIES: Record<CampusRole, readonly string[]> = {
  student: [
    t('嗨，我剛下課，先去吃點東西。'),
    t('你好，我在趕作業，先不聊太久喔。'),
    t('嗨，我剛好要找同學，一起走嗎？'),
    t('你好，今天課好多，先喘口氣。'),
  ],
  teacher: [
    t('早安，我剛忙完一堂課。'),
    t('你好，我正要去處理一點事情。'),
    t('午安，今天還順利嗎？'),
    t('你好，先慢慢走，別急著趕路。'),
  ],
  runner: [
    t('嗨，我先慢跑一下，很快就好。'),
    t('你好，我在熱身，等等再聊。'),
    t('借過喔，我從旁邊繞一下。'),
    t('嗨，我跑完這圈就休息。'),
  ],
  filmer: [
    t('嗨，我先補幾個畫面，很快就好。'),
    t('你好，我在找角度，不會擋路。'),
    t('嗨，我拍完這段就收工。'),
    t('你好，這邊光線不錯，借過一下喔。'),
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
  hint: t('靠近並面向路人，按 E 或點「打招呼」；路人會聊天、閱讀、運動與拍攝。'),
  roleStudent: t('大學生'),
  roleTeacher: t('老師'),
  roleRunner: t('大學生・慢跑'),
  roleFilmer: t('大學生・攝影社'),
} as const

// 雙方身分決定問句和答句，避免把學生的課表或社團台詞分給老師。
const facultyTalk: Record<'teacher' | 'asks' | 'answers', ChatLine> = {
  teacher: [t('下午的系務會議還是在原教室嗎？'), t('對，我上完這堂課就過去。')],
  asks: [t('上次的報告有找到資料嗎？'), t('有，老師，我昨天去圖書館借到書了。')],
  answers: [t('老師，下課後可以問您一個問題嗎？'), t('可以，我會在教室多留十分鐘。')],
}

export function campusChat(
  zone: CampusZone,
  variant: number,
  firstIdentity: CampusIdentity = 'student',
  secondIdentity: CampusIdentity = 'student',
): readonly [string, string] {
  if (firstIdentity === 'teacher') return secondIdentity === 'teacher' ? facultyTalk.teacher : facultyTalk.asks
  if (secondIdentity === 'teacher') return facultyTalk.answers
  return CHAT_LINES[zone][Math.trunc(variant) % CHAT_LINES[zone].length]!
}

export function campusReply(role: CampusRole, zone: CampusZone, variant: number): string {
  const replies = ROLE_REPLIES[role]
  return replies[(ZONE_INDEX[zone] + Math.trunc(variant)) % replies.length]!
}

export function campusText(key: keyof typeof CAMPUS_TEXT): string {
  return CAMPUS_TEXT[key]
}
