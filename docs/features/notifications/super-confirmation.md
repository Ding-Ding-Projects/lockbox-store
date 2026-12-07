# Super confirmation for destructive actions

[Back to Notifications](README.md)

![Super confirmation](../../screenshots/super-confirm-dark.png)

Anything that deletes data opens a small panel **beside the button that started it**. It is part of the app window itself, not a separate window.

1. The panel names the **exact action** (for example "Delete 2 notifications from the history") and lists the affected items, and says that it cannot be undone.
2. Two separate **keys** must both be turned. Turning one key leaves the slider locked; turning a key back locks it again.
3. Once both keys are turned, the **slider** unlocks. Only sliding it all the way confirms. Letting go before the end slides it back and nothing happens. With the keyboard, focus the slider and press End.
4. While the slider moves, the panel shakes harder the closer it gets; when it confirms, it pulses and disappears. Both animations stop when Motion is off or Windows reduced motion is on.
5. **Emergency exit** or Escape cancels at any point. Focus always returns to the button that opened the panel.

On a window narrower than 560 pixels the panel sits at the bottom of the window.

## Where it is used

Every action in the app that deletes or overwrites data:

- Removing one package or several selected packages in the Builder catalog.
- Clearing the install history (Store, Installed tab).
- Forgetting the secrets saved on this computer (Settings).
- Resetting every setting to its default (Settings).
- Clearing the accent colour history (Settings).
- Deleting notifications from the notification centre.

## Verification

`npm run e2e` checks, in the real window: the panel opens beside Delete with the slider locked; one key alone keeps it locked; Escape cancels with nothing deleted and focus back on Delete; both keys unlock it; a partial slide confirms nothing; a full slide deletes exactly the selected notifications; package removal names the package and waits for the gate; Emergency exit on Reset settings leaves every setting unchanged; the panel has a dialog role, a label, a named slider and pressed states on the keys; it speaks Cantonese; it does not animate with Motion off; and clearing install history works from the keyboard alone (Space on both keys, End on the slider).
