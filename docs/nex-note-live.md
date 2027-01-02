# Nex Note Live

The iPad app to play from at gigs. It shows the scores of a Google Drive folder and only reads them. Why it is an app of its own: `docs/adr/0006-nex-note-live-is-an-app-of-its-own.md`.

## Set up the folder

1. In the desktop app, open the library and choose **Same scores on every device …**. Choose a folder in Google Drive, for example `Music/Nex Note`. The app then keeps its library in `Nex Note Sync` inside it.
2. Put other scores beside it: `.musicxml`, `.mxl` and `.pdf`, also in subfolders. A file with the same music as a score of the library is shown once.
3. In Nex Note Live, sign in with Google and choose the same folder (Settings > Folder in Google Drive).

The iPad looks for changes every 15 seconds while the library is on screen, and never while you play.

## On the day of the gig

1. Open Nex Note Live with a network. The line at the top must say **all on this iPad** with a time of today. If it names missing scores, wait or check those files.
2. Open the setlist and wait for **15 of 15 ready to play**.
3. Turn on flight mode, close the app, open it again, and turn through the first two songs with the pedal.
4. Turn on **Gig lock** in the settings or on the stage.

## On stage

- Next: tap, swipe to the left or up, or the pedal (arrow right or down, Page Down). Back: tap on the left third, swipe to the right or down, or the other pedal. One more turn at the end opens the next score.
- A tap at the very top shows the buttons: part, two-step turns (½), dark stage, gig lock, size, leave.
- With the gig lock only turning is left. To leave, tap at the top and hold ✕.
- When you leave a running setlist, **Go on** returns to the same score, also after a restart. Newer versions wait until you choose **End setlist**, and are then offered.

## When something is wrong

| The app says | It means |
| --- | --- |
| No connection to Google Drive | Everything on the iPad can be played. It looks again by itself. |
| Google wants you to sign in again | The sign-in has ended. Newer versions come after you sign in; what is there stays. |
| Not on this iPad yet: … | These files are broken or not whole in Google Drive. An older version stays in use. |
| The newest version cannot be drawn | The version before it is shown. |

## Build it

Signing follows `docs/ipad-private-testing.md` and uses the same `ios/signing.local.xcconfig`.

1. Create a [Google Cloud project](https://console.cloud.google.com/projectcreate) and enable the [Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com).
2. Set up the [Google Auth Platform](https://console.cloud.google.com/auth/overview) for external users, add the scope `https://www.googleapis.com/auth/drive.readonly`, and [publish the app](https://console.cloud.google.com/auth/audience). In "Testing" a sign-in ends after 7 days.
3. Create a [client](https://console.cloud.google.com/auth/clients) of the type iOS with the bundle id `app.nexnote.live`.
4. Write its id into the untracked file `ios-live/google.local.xcconfig`:

   ```
   GOOGLE_CLIENT_ID = 000000000000-example.apps.googleusercontent.com
   ```

5. Run `npm run live:doctor` and `npm run live:install`.

| Command | Purpose |
| --- | --- |
| `npm run live:sync` | Build the shared core and copy it into `ios-live/`. |
| `npm run live:install` | Sync, sign, install and launch on the paired iPad. |
| `npm run live:doctor` | Check Xcode, signing and the Google client. |

## How it works

- `lib/live/library.ts` decides which version is shown. It reads the files of the other devices through `currentScores` in `lib/score-sync.ts`; `test/score-sync.test.ts` checks that a reader finds what a new device would get.
- `lib/live/draw.ts` engraves a score once; `lib/live/store.ts` keeps music, drawings and setlists in IndexedDB.
- `components/StageView.tsx` and `lib/stage-view.ts` are shared with the stage view of the editor.
- `ios-live/App/App/NexNoteLivePlugin.swift` holds the account and talks to Google. It logs nothing.
- `e2e/nex-note-live.spec.ts` plays a setlist of 15 made-up scores with a folder in memory. Open `/live/` in a browser to see the page; without the iPad it has no folder.
