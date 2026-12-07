'use strict';
// Funny levels: how playful the app's messages sound, from 1 (fully serious) to 5 (most playful),
// set separately for English and Cantonese. The level changes the voice only. The message itself,
// which names what happened, what it affects and what the options are, is always kept word for
// word; the level only adds an opening and a closing in the voice of its kind of message.
(function (root) {
  const MIN = 1; const MAX = 5; const DEFAULT = 5;
  const KINDS = ['success', 'info', 'warning', 'error'];

  // [opening, closing] for each kind and level, English then Cantonese. Level 1 adds nothing.
  const VOICE = {
    en: {
      success: [['', ''], ['', ' Done.'], ['Nice. ', ''], ['Sorted! ', ' Nicely done.'], ['Boom, nailed it! ', ' Treat yourself to a dumpling.']],
      info: [['', ''], ['Note: ', ''], ['Heads up: ', ''], ['Quick one: ', ' Carry on.'], ['Psst, fun fact: ', ' You are now 3% wiser.']],
      warning: [['', ''], ['Warning: ', ''], ['Careful: ', ''], ['Hold on a second: ', ' Worth a look.'], ['Whoa there, partner: ', ' Read that twice, it matters.']],
      error: [['', ''], ['Error: ', ''], ['That did not work: ', ''], ['Oops, that failed: ', ' Nothing was hidden from you.'], ['Well, that went sideways: ', ' The details above are the real ones.']],
    },
    yue: {
      success: [['', ''], ['', ' 完成。'], ['好。', ''], ['搞掂！', ' 做得好。'], ['勁呀，一嘢搞掂！', ' 獎自己一粒燒賣啦。']],
      info: [['', ''], ['留意：', ''], ['提提你：', ''], ['講句你知：', ' 繼續。'], ['喂喂，冷知識：', ' 你又叻多 3% 喇。']],
      warning: [['', ''], ['警告：', ''], ['小心：', ''], ['等陣先：', ' 值得睇吓。'], ['喂喂喂，停一停：', ' 睇多次，好重要。']],
      error: [['', ''], ['錯誤：', ''], ['唔得：', ''], ['哎呀，失敗咗：', ' 冇嘢收埋唔講。'], ['大鑊，走咗位：', ' 上面啲細節係真嘅。']],
    },
  };

  const clampLevel = (v) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(MAX, Math.max(MIN, n)) : DEFAULT;
  };
  const kindOf = (k) => (KINDS.includes(k) ? k : 'info');

  // The opening and closing for one language at one level.
  function frame(lang, kind, level) {
    return VOICE[lang === 'yue' ? 'yue' : 'en'][kindOf(kind)][clampLevel(level) - 1];
  }

  // Style one message. lang is the language setting: 'en', 'yue' or 'both'. In both, the English
  // slider styles the opening and the Cantonese slider adds its own closing.
  function style(text, { kind = 'info', lang = 'en', en = DEFAULT, yue = DEFAULT } = {}) {
    const msg = String(text ?? '');
    if (!msg) return msg;
    if (lang === 'yue') { const [o, c] = frame('yue', kind, yue); return `${o}${msg}${c}`; }
    if (lang === 'both') {
      const [o, c] = frame('en', kind, en);
      const [yo, yc] = frame('yue', kind, yue);
      const extra = `${yo}${yc}`.trim();
      return `${o}${msg}${c}${extra ? ` · ${extra}` : ''}`;
    }
    const [o, c] = frame('en', kind, en);
    return `${o}${msg}${c}`;
  }

  const api = { style, frame, clampLevel, MIN, MAX, DEFAULT, KINDS, VOICE };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Voice = api;
})(typeof window !== 'undefined' ? window : globalThis);
