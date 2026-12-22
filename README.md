# Multiple GC sender

Write one announcement and send it to each LGU Messenger group chat.

## Run
    npm install      (first time only)
    npm run dev      (or: npm start)

This opens http://localhost:3000 in your browser. Stop it with Ctrl+C.
Use another port with `PORT=4000` (PowerShell: `$env:PORT=4000; npm run dev`).

Needs Node and Microsoft Edge (or Google Chrome) on this computer.

## Set up another computer
Easiest: open the Vercel site on that computer and click **Download setup**, then open the downloaded
`setup-multiple-gc-sender.bat`. It installs Node.js if needed (with winget), downloads the app from GitHub
(`master` branch) into `%LOCALAPPDATA%\Multiple GC sender\app`, runs `npm install` and turns on auto-start.
The site notices when it is done. Run the same file again later to update the app.

Or by hand:
1. Download the app (on GitHub: Code, Download ZIP) and extract it.
2. Double-click `setup.bat`. It checks Node.js (and opens its download page if missing), runs `npm install`,
   and turns on auto-start. Then it opens the Vercel site.
3. The first time you use Send to all, log in to Facebook in the Edge window.

To move the GC list: **Export list** (under Add GCs) on one computer, then **Import list** on the other.
GCs already in the list are not added twice. The same steps are in the site's **Setup guide**.

## Start by itself with Windows
So you never have to run `npm run dev`:

    npm run autostart:on     (once)

The app then starts hidden each time you log in to Windows, and right away. Open http://localhost:3000
or your Vercel site and Send to all is ready. Output goes to `%LOCALAPPDATA%\lgu-gc-sender\server.log`.
After updating the app's files, run `npm run autostart:off` then `npm run autostart:on` to restart it.
To stop it for good: `npm run autostart:off`.

## Send to all
Sends the announcement to every selected GC that has not been sent yet:

1. A separate Edge window opens. The first time, log in to Facebook in it. The login is kept in
   `%USERPROFILE%\.lgu-gc-sender\messenger-profile`, so later runs start right away.
2. For each GC it opens the link, pastes the message (with `@LGU` replaced by the GC name), checks that the
   message box shows exactly your announcement, attaches your photos or files, then presses Enter.
   If the text differs, it does not send.
   It waits 5–10 seconds between GCs. Do not use that window while it runs.
3. The list shows Sent, Failed (with the reason) or In line. Press Stop sending to stop after the current GC.

Attached files (up to 10, 25 MB each) are sent with every GC. They are kept in a temporary folder
only while sending, then deleted. You can send files with no message.

To log out or use another account, close the app and delete the `messenger-profile` folder.

**Facebook's rules do not allow automated messages from a personal account. Facebook may restrict or
block the account that sends them.** Keep the list to your real LGU GCs and do not shorten the wait.
If Facebook changes Messenger's page, sending may fail ("Could not find the message box") until
`messenger.js` is updated.

## GC names
After you save GC links without names, the app opens Edge for a moment, reads each GC's name and
fills it in. Names you already typed are not changed. Use **Get GC names** above the list to try again.
If a name is not found, type it yourself.

## One at a time
The Send button on each GC (and the button under Send to all) copies the message and opens the GC.
Press Ctrl+V, then Enter in Messenger. This also works when `index.html` is opened directly, without the server.

## Deploy to Vercel
`vercel.json` deploys the page only (`index.html`, `app.js`, `style.css`); `.vercelignore` leaves out the server.

Send to all, attachments and GC names still run on your computer. To use them from the Vercel site:
1. Put your Vercel address in `config.json`:

       { "allowedOrigins": ["https://your-app.vercel.app"] }

2. Run `npm run dev` on your computer, then open (or reload) the Vercel site in Edge or Chrome.
   The first time, the browser asks to let the site reach your computer or local network: allow it.

Only the addresses in `config.json` can use the local app, so other websites cannot send from your account.
If the local app is not running, the Vercel site works one GC at a time, and the browser console shows one
failed request to localhost; that is expected. If you run the app on another port, open the site with `?port=4000`.
The GC list is saved in each browser and site, so it does not carry over between localhost and the Vercel site.

## Files
- `index.html`: page structure and text
- `style.css`: colors and layout (colors are at the top, in `:root`)
- `app.js`: GC list, Send, Send to all progress, counter, saving
- `server.js`: local server; only reachable from this computer, and only this page can start sending
- `messenger.js`: controls Edge to send the messages
- `setup-multiple-gc-sender.bat`: one-file setup downloaded from the site (also updates the app)
- `setup.bat`: setup from an extracted copy of the app
- `autostart.js`: turns starting with Windows on or off
- `config.json`: websites (your hosted copy) allowed to use the local app

## Data
Saved in the browser's localStorage under `lgu-gc-sender`:

    { "text": "draft", "items": [["id", { "name", "link", "at", "on", "done", "sent" }]] }

`at` is when the GC was added, `on` is whether it is included, `done` is when it was opened or sent (or null),
and `sent` is true when Send to all sent it. "Opened" (one at a time) does not mean sent.
