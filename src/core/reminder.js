'use strict';
// The "Did you clean the mess yet?" reminder: at most one every few hours (3 at least), never piled up.
// The main process owns the clock and the saved times, so restarts and extra windows never add a reminder.
const HOUR = 60 * 60 * 1000;
const MIN_HOURS = 3;
const CHOICES = [3, 4, 6, 8, 12, 24];

// Shortest allowed interval is 3 hours; anything else falls back to the nearest allowed choice above it.
function cleanHours(h) {
  const n = Number(h);
  if (!Number.isFinite(n) || n < MIN_HOURS) return MIN_HOURS;
  return CHOICES.find((c) => c >= n) || CHOICES[CHOICES.length - 1];
}

// When the next reminder may appear: hours after the last one, or after first use when there was none.
function nextDue({ firstUse, last, hours }) {
  const from = Number.isFinite(last) ? last : firstUse;
  return from + cleanHours(hours) * HOUR;
}

// Whether a reminder should show now. Missed reminders never pile up: one is due, never several.
function isDue({ enabled, firstUse, last, hours }, now) {
  if (enabled === false || !Number.isFinite(firstUse)) return false;
  return now >= nextDue({ firstUse, last, hours });
}

// Milliseconds until the next check; checks at least every 10 minutes so a long sleep is noticed.
function waitMs(st, now) {
  if (st.enabled === false || !Number.isFinite(st.firstUse)) return 10 * 60 * 1000;
  return Math.max(1000, Math.min(10 * 60 * 1000, nextDue(st) - now));
}

module.exports = { HOUR, MIN_HOURS, CHOICES, cleanHours, nextDue, isDue, waitMs };
