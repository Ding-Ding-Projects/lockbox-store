# Update coming soon

[Back to Store](README.md)

![Update coming soon while a build runs (demonstration data)](../../screenshots/coming-soon-dark.png)

Every push to `main` starts a release build on GitHub. While that build runs, **Settings → Builds on the way** shows it as **Update coming soon**, so you can see the next version arrive instead of a plain "up to date".

## What it shows

- The coming build number (`0.2.<run number>`, the same number the release workflow gives the package), the change title and its commit.
- When the build started and how long it has run, in 24-hour time, and **about how long is left**. The estimate is the median of the last five successful builds and is always labelled as an estimate. With no earlier builds it says there is no estimate yet.
- A **whole-run bar** with one segment per step, and live counts of jobs and steps that are done, running, waiting, failed and skipped.
- Every **job** with its icon, state chip, Actions runner, start time, duration and a progress bar. The bar shows the real fraction of finished steps; with no step list there is no number, so it shows no number.
- Every **step** of every job with its own icon, state chip, start time, duration and bar. A running step shows an indeterminate wave, because GitHub does not report how far through a step it is.
- **Problems**: every error, warning and note GitHub records for the build (check-run annotations), newest first, each with its job and line. Each one opens to show its text and links to the job log on GitHub. A failed build leads with its **first problem** at the top.
- **Console**: a terminal-style log with timestamps and the log's own ANSI colours. It follows new lines until you scroll up. Then it pauses and offers **Follow newest lines**. It has **search with the regular expression builder**, **Copy log** and **Jump to first problem**.
- **What this build contains**: the commits between the version you have and the coming one.

![A failed build with its first problem, the problem list and the console (demonstration data)](../../screenshots/coming-soon-failed-dark.png)

### Where the console lines come from

The app does not invent log lines. It says which kind of log it is showing:

- **Without a GitHub sign-in** it shows the step timeline from the public build record: one line when each step starts and one when it finishes, using the record's own times. GitHub only gives full job logs to signed-in readers.
- **With the GitHub CLI signed in on this computer** it also reads the full log of a finished job. GitHub publishes a job's log only when that job finishes, so while a job runs the timeline is shown and the full log appears afterwards. A log longer than 2000 lines shows its last 2000 lines and says so.

The sign-in is the one the GitHub CLI already holds. Its token stays in the main process. It is never shown in the window and never written anywhere.

## States

| State | What you see |
| --- | --- |
| No build on the way | The block is absent, not empty. |
| Running | Update coming soon, with everything above. |
| Stalled | It says the build looks stalled when it runs three times longer than earlier builds, or no step has started for 20 minutes. |
| Failed | Build failed, led by its first problem. |
| Replaced | A newer push overtook the build; it names the build that replaced it. |
| Published | The build is published. From here it arrives as the ordinary update under Automatic updates. A notification says so, following your notification preferences. |
| Offline, unknown, paused | GitHub could not be reached, gave an answer the app could not read, or limits how often it can be asked (with the time of the next try). |

## What it never does

Update coming soon only reads. It never downloads, installs or restarts anything, and it never changes **Automatic updates**. The unit tests check that the watcher's source cannot reach the updater, start processes or write files.

## Network and privacy

- It reads only this repository's public build record: release workflow runs, the jobs and steps of one run, check-run annotations and the commit comparison. A signed-in GitHub CLI adds only the finished job log.
- It asks every 90 seconds while a build is on the way and every 15 minutes otherwise. Repeated requests send the previous answer's tag, so unchanged answers cost almost nothing. When GitHub asks it to wait, it waits until the time GitHub gives.
- No account, catalog, package or personal data is sent. Turn **Builds on the way** off to stop all of these requests.

## Presentation

It fits a phone-width window. The text is in English, Cantonese or both. Every control works from the keyboard. Stage changes are announced to screen readers through a polite live region. With Motion off or Windows reduced motion, the waves, spinners and entry animation stop and show a still frame.

![Update coming soon on a phone-width window (demonstration data)](../../screenshots/phone-coming-soon-dark.png)

## Verification

- `npm test` (`test/build-watch.test.js`) covers these with recorded GitHub answers:
  - build numbers;
  - an absent block when nothing is newer;
  - real step progress, counts and the median estimate;
  - stall detection;
  - the failed build's first problem and newest-first ordering;
  - the published, replaced, offline and rate-limited states;
  - console lines that come only from the record or a real log;
  - no token and no log request without a sign-in;
  - a source check that nothing can install, download or restart.
- `npm run e2e` drives the real block in the window:
  - absent with no build;
  - a running build with nine steps, a labelled estimate, a real progress value and a wave;
  - the screen-reader announcement;
  - a failed build led by its first problem;
  - Jump to first problem focusing the failing line;
  - the console search through the regex builder, kept across a refresh;
  - ANSI colours;
  - Cantonese;
  - a still frame with Motion off;
  - the switch hiding the block and saving the choice.
- Against the live GitHub record on 2026-12-07, the watcher worked in both directions. As version 0.2.18 it reported build 0.2.19 as published: one job, ten finished steps, a 2 min 8 s estimate from five builds, one commit in the contents and the step timeline with the sign-in note. As version 0.2.19 it reported nothing on the way.
- A real build watched while it ran: during release build 0.2.20 the watcher, acting as version 0.2.19, reported running with each step change and then published (docs/evidence/coming-soon-live-2026-12-07.json).
- Not yet verified: the same in an installed copy of the app, and the queued state.
