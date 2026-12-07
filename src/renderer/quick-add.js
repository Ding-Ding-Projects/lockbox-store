'use strict';
// Quick add: every message that tells the person to set or turn on something in Settings carries
// the matching entry right there. This is the hand-written list of those pointers. Each one names
// the message key, where it appears, its quick entry and the stored setting it writes, which is the
// same key the Settings row writes. test/quick-add.test.js compares this list with the messages.
(function () {
  window.QUICK_ADD = [
    { message: 'wizFunny', where: 'first-run guide, last page', quick: ['#wiz-funny-en', '#wiz-funny-yue'], keys: ['funnyEn', 'funnyYue'], row: ['#s-funny-en', '#s-funny-yue'] },
    { message: 'remindOffDone', where: 'notification after turning the clean-up reminder off', quick: ['action:qaTurnOn'], keys: ['cleanReminder'], row: ['#s-remind'] },
    { message: 'lfsOff', where: 'notification after saving the second destination as off', quick: ['action:qaTurnOn'], keys: ['lfsEnabled'], row: ['#lfs-enabled'] },
  ];
})();
