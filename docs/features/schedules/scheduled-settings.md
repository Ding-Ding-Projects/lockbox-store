# Scheduled settings

Settings, **Schedules** changes some settings for a while and then puts yours back. A schedule can switch the app to the dark theme every night, silence the action sounds while a Home Assistant "movie time" switch is on, or take its settings from a JSON address your office runs. Your saved settings are never changed by a schedule; when it ends, they come back exactly as they were.

![The Schedules list in Settings](../../screenshots/schedules-dark.png)

## What a schedule can change

Each schedule sets any of these, and leaves the rest as they are ("Keep"):

| Setting | Values |
| --- | --- |
| Language | English, Cantonese, both |
| Theme | System, light, dark |
| Motion | on, off (your system's reduce-motion setting still wins) |
| Action sounds | on, off |
| Dialog emoji | on, off |
| Funny level, English and Cantonese | 1 to 5 |
| Accent colour | any colour |
| App name | up to 60 characters, shown in the window title and on screen |

While a schedule applies, the Settings controls keep showing your own choices, so you always see what will come back.

## Making a schedule

1. Choose **Add a schedule…**. The editor opens with a sample night window, 21:00 until 07:00.
2. Give it a name and set **From** and **Until** in 24-hour time.
3. Optionally set a **first day** and a **last day**.
4. Choose **Every day** or **Only these days** and tick the weekdays.
5. Choose where the settings come from (below), then pick the settings it changes.
6. Choose **Save**. If anything is wrong, the editor names the field and puts the cursor in it; nothing is saved until every field is valid.

![The schedule editor](../../screenshots/schedule-editor-dark.png)

## Time window rules

- Times follow this computer's clock and time zone, including daylight saving. The tile shows the time zone in use.
- An end before the start runs past midnight: 21:00 until 07:00 covers the night and the next morning.
- The same start and end means the whole day.
- A window that crosses midnight belongs to the day it **starts**. Tick Friday for a Friday-night-to-Saturday-morning window; the first and last day work the same way, and both are included.
- Ticking all seven days is saved as Every day.
- Windows are checked every 20 seconds, so a schedule starts and ends within about 20 seconds of its time.

## Where the settings come from

**Chosen here.** The settings you pick apply for the whole window.

**Home Assistant switch.** The settings you pick apply during the window only while a `binary_sensor` or `input_boolean` entity reports `on`. Enter the Home Assistant address (for example `https://homeassistant.local:8123`), the entity ID and a long-lived access token from your Home Assistant profile. Only the entity's state is read; nothing is ever changed in Home Assistant.

**A settings address.** During the window, the settings come from a JSON address you run. It must answer within 8 seconds, without a redirect, with at most 64 KB of:

```json
{ "version": 1, "settings": { "theme": "dark", "language": "yue", "sounds": false } }
```

Only `language`, `theme`, `motion`, `sounds`, `funnyEn`, `funnyYue`, `dialogEmoji`, `accent` and `displayName` are accepted, each checked against the same list as the editor. One unknown name or invalid value refuses the whole answer.

Sources are asked every 1 to 60 minutes (**Check sources every**, 5 by default), at once when a window opens, and whenever you choose **Check sources now**. Only schedules whose window is open are asked on their own; **Check sources now** also asks the closed ones, so you can test a new address or token straight away.

## When two schedules overlap

They both apply. For a setting both of them set, the **lower** schedule in the list wins. Use the up and down buttons on each row to change the order.

## Status and failures

Each row says whether the schedule is applying now, is outside its window, is waiting for its source, or that the switch is off, followed by its next start or end in 24-hour time. The line at the top names every schedule applying now.

When a source fails, the row says why, and one notification with **Open schedules** is shown. The same unchanged failure is not announced again; a new or different failure is.

- A source that cannot be reached, answers late, redirects, sends too much or sends an invalid answer keeps its **last good answer**. A failure never turns a schedule on.
- A missing or refused Home Assistant token stops that schedule until the token is fixed, because an answer from before the token was refused can no longer be trusted.

## Privacy and security

- The Home Assistant token is saved encrypted on this computer, in the same protected file as the other sign-in details, under the address it belongs to. It is never written to the settings file, shown again, logged, or sent anywhere but that exact address, and only as an `Authorization` header. **Forget the saved token** deletes it.
- Addresses must use `https`; plain `http` is allowed only for this computer (`localhost`, `127.0.0.1`, `[::1]`). Addresses with a user name, password or `#` part are refused.
- Answers are read by the main process, never by the window, and are limited in size and time as described above.
- Schedules are saved in the settings file, so they travel with the profile folder and its history and backup.

## Info buttons

Every control in the tile and the editor has an info button with an explanation, steps, a worked example and a sample-only playground: the time window, dates, weekdays, addresses, entity names and answer checks can all be tried on sample values without touching your settings.

## Verification

- `test/schedule.test.js`: the time window rules (midnight crossing, whole day, dates, weekdays, daylight saving), precedence, the answer checks, the main-process runner with a stand-in network (Home Assistant on, off, missing and refused token; address valid, invalid, redirect, oversized; an older answer never replacing a newer one; a closed window not asked; one alert per unchanged failure).
- End-to-end checks drive the real window against a local test server: a refused empty name, a whole-day schedule changing theme and language while the saved settings stay, switching off, a settings address setting the window title, an invalid answer keeping the last good one, a Home Assistant schedule with no token, with a token, on and off, the token absent from settings, reordering, and removal through the full confirmation.
- Screenshots: `schedules-dark.png`, `schedule-editor-dark.png`, `schedules-phone-dark.png` in `docs/screenshots`.
