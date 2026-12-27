자기 (CHAGI) - our dates, photos and milestones
===========================================

What's in this folder
  index.html, app.js     the app
  sw.js                  lets the app open offline
  manifest.webmanifest   app name, colours and icon for the home screen
  icons/                 home-screen icons
  google-drive-script.txt  optional: the Google script for automatic backups

Put it online with GitHub Pages (same as Pocketbook)
  1. On github.com, click + > New repository. Name it "chagi", set it to Public, click Create.
  2. Click "uploading an existing file" and add everything in this folder. Commit changes.
  3. Settings > Pages > Branch: main, / (root) > Save.
  4. After a minute or two your link is https://YOURNAME.github.io/chagi/

Install it on your iPhone
  1. Open the link in Safari, tap Share > Add to Home Screen > Add.
  2. Open 자기 from the home-screen icon, and ONLY add your data there.
     (Safari and the home-screen app keep separate storage on iPhone.)
  3. Turn on Settings > App lock.

Your data
  - Dates, notes and photos are stored only on your phone. The repo holds the app's code and nothing else.
    Anyone can open the link, but they get their own empty 자기, never yours.
  - The page's security rules block it from sending data anywhere except your own Google script, and only if
    you turn on Google Drive backup. Those backups are encrypted with your password before they leave the phone.
  - Location details are removed from photos when you add them.
  - The app lock keeps people out of the app on your phone. It is a lock screen: the stored data itself is
    protected by your iPhone's own passcode and encryption.
  - Back up from Settings > Back up now, with a password, and keep the file in Files or iCloud Drive.
    Or set up Settings > Google Drive backup (steps are at the top of google-drive-script.txt).
    Without a backup there is no other copy: deleting the home-screen icon or losing the phone deletes everything.
  - Never upload a backup file (.chagi) to GitHub.

Updating the app later
  Upload the new files over the old ones and change VERSION in sw.js (e.g. v2).
  Your data on the phone is not affected.
