# Nex Note Live is an app of its own that only reads Google Drive

Playing from the iPad on a stage and editing on it want opposite things: on stage nothing may change, ask or move by itself. Nex Note Live is therefore a second native iPad app (`app.nexnote.live`, `ios-live/`) on the same shared core, beside the editor. It installs, updates and crashes apart from it, has no editor and no AI, and contains no way to write a score or a sync file.

It reads the folder of `0005` through the Google Drive API, because the folder dialog of iPadOS does not offer Google Drive (tried on 2027-01-02 with iPadOS 27.2.1, although single files and other providers are there). iCloud Drive would have worked in that dialog, but the owner keeps the scores in Google Drive and also works on Linux.

The sign-in uses an iOS client with PKCE, which has no secret. The refresh token stays in the Keychain of the iPad and never reaches the web view. The permission is `drive.readonly`: it covers the whole Drive, since Google does not say that the narrower `drive.file` reaches files that another program adds to a folder later. The app itself asks only for the chosen folder and for the record of changes.

## Consequences

Whoever builds the app needs a Google Cloud project of their own; its client id is not in the repository. Google does not promise how long the sign-in of an app it has not reviewed lasts. When it ends, newer versions stop coming, and everything on the iPad can still be played.

A new version replaces the old one only after it was stored whole and drawn once. Scores of a setlist are drawn before the gig and stored as drawings, so that nothing is engraved between two songs.
