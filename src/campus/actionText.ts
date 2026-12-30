import { lang, t } from '../i18n'

const controls = {
  'zh-TW': {
    leftMouse: '左鍵',
    hit: '出拳', sit: '坐下', stand: '起身', sorry: '道歉',
  },
  'zh-CN': {
    leftMouse: '左键',
    hit: '出拳', sit: '坐下', stand: '起身', sorry: '道歉',
  },
  en: {
    leftMouse: 'LMB',
    hit: 'Punch', sit: 'Sit', stand: 'Stand up', sorry: 'Apologize',
  },
  ja: {
    leftMouse: '左クリック',
    hit: 'パンチ', sit: '座る', stand: '立つ', sorry: '謝る',
  },
}[lang]

export const actionText = {
  ...controls,
  bump: [t('欸！珍珠差點從鼻孔出來！'), t('我有修課，沒修保險欸！'), t('借過就好，不用借我飛吧！')],
  hurt: [t('欸！這堂不是拳擊課！'), t('等一下！我沒接武打戲！'), t('導演！這個來真的欸！')],
  warn: t('看什麼？想加簽喔？'), stop: t('別動手，有話好好說！'), danger: t('小心，快閃開！'),
  teacher: t('走這麼快，作業交了嗎？'), teacherHurt: t('這個動作，期末不考！'), teacherCalm: t('好，出席算你一次。'),
  calm: t('好啦，珍珠還在，原諒你。'), peace: t('好，這段剪掉。'),
}
