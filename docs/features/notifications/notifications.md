# Toasts and the notification centre

[Back to Notifications](README.md)

![Corner toasts](../../screenshots/toasts-dark.png)

## Toasts

Every message the app gives (an install result, a saved setting, an export, an error) appears as a **toast in the bottom-right corner**. Toasts are glass notes that stack without overlapping. None of them opens a dialog or stops the app; dialogs are kept for real decisions such as confirmations and sign-ins.

- **Success and information** leave by themselves after six seconds.
- **Warnings and errors** stay until dismissed and are announced to screen readers as alerts.
- Every toast has a **dismiss button** of at least 40 by 40 pixels with an accessible name, and may carry an action such as *Show details*.
- On a narrow window the toasts span the width above the bottom bar.

## The notification centre

![Notification centre](../../screenshots/notifications-dark.png)

Open it from **Alerts** in the navigation rail; the badge counts unread notifications. Every notification is kept here, including the ones already dismissed, up to the latest 300, in this computer's app storage.

- **Search** in plain text or with the regular expression builder (the `.*` button).
- **Show** all, unread, errors, warnings, successes or information.
- **Select every match** or **Invert selection**, then **Mark read** or **Delete…**. Each row has its own checkbox and a **Mark read** button. **Mark all read** clears the badge.
- **Delete…** opens the [super confirmation](super-confirmation.md); nothing is deleted without both keys and a full slide.
- **Export CSV** and **Export JSON** save what the current search and filter show, or only the selected notifications when some are selected. Exports contain the time, kind, read state, title and text, nothing else.
- Escape or the close button closes the centre and returns focus to Alerts.

## Verification

`npm run e2e` drives the real window: toasts appear in the corner and not as a dialog, every toast has a 40 px dismiss button, an error is still there after information has gone, the centre keeps dismissed notifications, search narrows the list, select every match selects only matches, and delete goes through the super confirmation (see that article for its checks).
