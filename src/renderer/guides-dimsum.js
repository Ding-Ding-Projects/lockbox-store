'use strict';
// Info-button guide for the dim sum surprise switch. Sample values only.
(function () {
  const G = window.GUIDES = window.GUIDES || {};
  const ok = (en, yue) => ({ ok: true, text: [en, yue] });
  G['s-dimsum'] = {
    target: '#s-dimsum', name: ['Dim sum surprise', '點心驚喜'], covers: ['ds-tile'],
    what: ['About one start in ten, a small card shows a dim sum dish from the public dim sum catalog for twelve seconds, with its English and Chinese names and a photo. It never takes focus, never blocks anything and never shows on the first run or with a dialog open. The switch is a joke: it cannot be turned off, and it says so.', '大約十次開 App 有一次，會有張細卡片顯示一款嚟自公開點心目錄嘅點心十二秒，有中英文名同相片。佢唔會搶焦點、唔會擋住任何嘢，第一次開或者有對話框嘅時候都唔會出。個掣係玩嘢：熄唔到，仲會話你知。'],
    steps: [['Try turning the switch off.', '試吓熄個掣。'], ['It slides back on and a short note explains why.', '佢會彈返開，仲有短訊解釋。']],
    example: { try: ['Turn the sample switch off.', '將樣本掣熄咗。'], expect: ['It is on again.', '佢又開返。'] },
    play: { kind: 'switch', label: ['Sample switch', '樣本開關'], sample: true, result: (v) => (v ? ok('On, as always.', '開住，一如以往。') : ok('Nice try. Dim sum surprise cannot be turned off. The switch is back on.', '幾好嘅嘗試。點心驚喜係熄唔到㗎。個掣已經開返。')) },
  };
})();
