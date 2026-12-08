#!/usr/bin/env node
// Prints the timing lines a release carries, from real timestamps only.
//
//   node scripts/release-timing.js --started <ISO> --completed <ISO>
//
// The release workflow passes the first job's startedAt from the run record and the moment
// its publication step finished. A missing or unreadable timestamp prints a line saying so
// instead of a guessed figure.
'use strict';

function pad(x) { return String(x).padStart(2, '0'); }

function utc(d) { return d.toISOString().replace(/\.\d{3}Z$/, 'Z'); }

function timing(started, completed) {
  const a = new Date(started), b = new Date(completed);
  if (!started || !completed || isNaN(a) || isNaN(b) || b < a) {
    return [
      `Workflow timing was not recorded: the run gave started ${started || 'nothing'} and completed ${completed || 'nothing'}, so no duration is reported.`,
    ];
  }
  const secs = Math.round((b - a) / 1000);
  const duration = `${pad(Math.floor(secs / 3600))}:${pad(Math.floor((secs % 3600) / 60))}:${pad(secs % 60)}`;
  return [
    `Workflow started: ${utc(a)}`,
    `Workflow completed: ${utc(b)}`,
    `Workflow duration: ${duration}`,
  ];
}

module.exports = { timing };

if (require.main === module) {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : ''; };
  process.stdout.write(timing(arg('--started'), arg('--completed')).join('\n') + '\n');
}
