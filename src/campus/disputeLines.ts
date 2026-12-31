import { local } from './storeCart'

export const disputes = [
  {
    topic: 'Group report',
    accuse: local('你把我的投影片刪了嗎？', '你删了我的幻灯片吗？', 'Did you delete my slides?', '私のスライド消した？'),
    defend: local('我沒刪，是你存錯檔。', '不是我，是你存错文件。', "I didn't. You saved the wrong file.", '違う、君が別名保存した。'),
    escalate: local('那怎麼只剩我的封面？', '那怎么只剩我的封面？', 'Then why is only my cover left?', 'じゃあ、表紙だけなのは？'),
    clarify: local('看手機，老師收的是舊檔。', '看手机，老师收的是旧文件。', "Check my phone—the teacher got the old file.", '携帯見て。先生には旧版を送った。'),
    apology: local('啊我看錯了，請你喝飲料！', '啊我看错了，请你喝饮料！', 'Oops, my bad. Drinks are on me!', '見間違えた！飲み物おごる。'),
  },
  {
    topic: 'Story photo',
    accuse: local('你怎麼偷拍我發限動？', '你偷拍我发限时干嘛？', 'Why did you film me for your story?', 'なんで私を盗撮してるの？'),
    defend: local('我拍的是夕陽，你剛好入鏡。', '我拍的是夕阳，你刚好入镜。', 'I filmed the sunset. You walked in.', '夕日を撮ったら君が入った。'),
    escalate: local('那你幹嘛不先問我？', '那你怎么不先问我？', "Why didn't you ask first?", '先に聞いてよ！'),
    clarify: local('看手機，限動只有夕陽。', '看手机，限时只有夕阳。', 'Look—only the sunset was posted.', '見て、載せたのは夕日だけ。'),
    apology: local('原來是我自戀，抱歉啦！', '原来是我自恋，抱歉啦！', 'Wow, my ego. Sorry!', '自意識過剰だった、ごめん！'),
  },
  {
    topic: 'Drink mix-up',
    accuse: local('你拿走我的珍奶了吧？', '你拿走我的奶茶了吧？', 'Did you take my bubble tea?', '私のタピオカ取った？'),
    defend: local('這杯是我先放桌上的。', '这杯是我先放桌上的。', 'This one was on my table.', 'これは私が先に置いた。'),
    escalate: local('那我的杯子怎麼不見？', '那我的杯子去哪了？', 'Then where did mine go?', 'じゃあ私のはどこ？'),
    clarify: local('看訂單，兩杯都一樣。', '看订单，咱们点的是同款。', 'Check the order—we got the same drink.', '注文を見て。同じ飲み物だよ。'),
    apology: local('啊，我的還在茶屋！拍謝啦！', '啊，我的还在茶屋！抱歉！', 'Mine’s still at the tea shop! Sorry!', '私のはまだお店だ！ごめん！'),
  },
  {
    topic: 'Camera loan',
    accuse: local('你借相機怎麼沒先說？', '你借相机怎么没先说？', 'Why borrow my camera without asking?', 'カメラ借りるなら先に言って！'),
    defend: local('我有傳訊息給你啊。', '我给你发消息了呀。', 'I did message you.', 'メッセージしたよ。'),
    escalate: local('哪一則？我根本沒看到！', '哪一条？我根本没看到！', 'Which one? I saw nothing!', 'どれ？全然見てない！'),
    clarify: local('看手機，我傳到社團群組了。', '看手机，我发到你社团群了。', 'Look—I sent it to your club chat.', 'ほら、部活のグループに送った。'),
    apology: local('抱歉我漏看，請你喝咖啡！', '抱歉我漏看，请你喝咖啡！', 'Missed it. Coffee on me—and the lens!', '見落とした！コーヒーおごる。'),
  },
  {
    topic: 'Venue clash',
    accuse: local('這場地我先訂了，你怎麼搶？', '场地我先订了，你怎么抢？', 'I booked this space. Why take it?', '先に予約したのに、横取り？'),
    defend: local('我也有預約，時間是現在。', '我也预约了，时间就是现在。', 'I booked it too—right now.', '私も今の時間で予約した。'),
    escalate: local('現在？我的預約呢？', '现在？那我的预约呢？', "Then where's my booking?", 'じゃあ私の予約は？'),
    clarify: local('看手機，你訂的是下週同時段。', '看手机，你订的是下周同一时段。', "Your phone says next week, same time.", '見て、君のは来週の同じ時間。'),
    apology: local('我搞錯了，今天讓你！', '我搞错了，今天让你！', 'My bad. You have it today!', '勘違いだった！今日はどうぞ。'),
  },
] as const

export const disputeText = {
  director: local('女主任', '女主任', 'Director', '女性主任'),
  suit: local('黑衣人', '黑衣人', 'Man in black', '黒服の男'),
  mediate: local('勸架', '劝架', 'mediate', '仲裁'),
  help: local('同學，別吵了！', '同学，别吵了！', 'Hey, stop arguing!', '君たち、ケンカはやめて！'),
  call: local('主任來了！還帶了一群黑衣人！', '主任来了！还带了一群黑衣人！', 'The director’s here with her entourage!', '主任だ！黒服の人たちも来た！'),
  stop: local('兩位同學，先停一下！', '两位同学，先停一下！', 'You two, hold on a second!', '二人とも、ちょっと待って！'),
  ask: local('一次一個說，手機拿給我看。', '一个一个说，手机给我看看。', 'One at a time. Show me your phone.', '一人ずつ話して。スマホを見せて。'),
  thanks: local('謝謝你勸我們，我先聽他說。', '谢谢你劝我们，我先听他说。', "Thanks. I'll hear them out.", 'ありがとう。まず話を聞く。'),
  clear: local('誤會解開了，快去上課！', '误会解开了，快去上课！', 'Glad we cleared that up. Off to class!', '誤解が解けたね。早く授業に行って！'),
  warn: local('同學，別動手！', '同学，别动手！', "Hey, don't get physical!", '君たち、手を出さないで！'),
} as const
