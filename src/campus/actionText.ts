import { lang } from '../i18n'

export const actionText = {
  'zh-TW': {
    hit: '出拳', sit: '坐下', stand: '起身', sorry: '道歉',
    bump: ['欸！走路看一下啦！', '你撞到我了！', '小心，差點跌倒！'],
    hurt: ['你幹嘛打人！', '住手！', '別再靠近了！'],
    warn: '你看什麼？', stop: '別動手，有話好好說！', teacher: '同學，走路請小心。',
    calm: '好啦，下次小心一點。', peace: '好，到這裡就好。', danger: '小心，快閃開！',
  },
  'zh-CN': {
    hit: '出拳', sit: '坐下', stand: '起身', sorry: '道歉',
    bump: ['哎！走路看一下啊！', '你撞到我了！', '小心，差点摔倒！'],
    hurt: ['你干吗打人！', '住手！', '别再靠近了！'],
    warn: '你看什么？', stop: '别动手，有话好好说！', teacher: '同学，走路请小心。',
    calm: '好啦，下次小心一点。', peace: '好，到这里就好。', danger: '小心，快闪开！',
  },
  en: {
    hit: 'Punch', sit: 'Sit', stand: 'Stand up', sorry: 'Apologize',
    bump: ['Hey! Watch it!', 'You ran into me!', 'I nearly fell!'],
    hurt: ['Why did you hit me?', 'Stop it!', 'Stay back!'],
    warn: 'What are you looking at?', stop: 'Hey, talk it out!', teacher: 'Please watch your step.',
    calm: 'Okay, just be careful.', peace: 'Okay. Let’s leave it there.', danger: 'Look out!',
  },
  ja: {
    hit: 'パンチ', sit: '座る', stand: '立つ', sorry: '謝る',
    bump: ['ちょっと、前見てよ！', 'ぶつかったよ！', '転びそうになったよ！'],
    hurt: ['なんで殴るの！', 'やめて！', '近寄らないで！'],
    warn: '何見てるの？', stop: '暴力はやめて、話し合おう！', teacher: '気をつけて歩いてくださいね。',
    calm: 'もういいよ。次は気をつけてね。', peace: 'わかった。ここまでにしよう。', danger: '危ない、よけて！',
  },
}[lang]
