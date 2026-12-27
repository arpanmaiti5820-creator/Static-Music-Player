# Static — full-stack music player

Static uses vanilla HTML, CSS and JavaScript, Node.js, Express and the official MongoDB driver. No frontend build step. Node.js 24 LTS recommended.

## 1. Run the player

Extract the ZIP, open the Static folder in VS Code and run these commands in its terminal.

    npm ci
    npm start

Open http://localhost:3000 in a browser. Use the server URL because opening index.html directly bypasses the API. Four short original instrumental demos and locally served art are included. Track and artist names are fictional. No external accounts are needed to listen. Guests keep playlists, likes and history in this browser. Guest and signed-in libraries are separate.

Use Play mix or a track cover to start. Click the three dots in a track row to queue it or save it to a playlist. The plus beside Play mix saves the whole mix. Use the repeat button to cycle through off, queue and single track. Space toggles playback when focus is outside a control. Press / to search. On phones, open the menu at the upper left.

## 2. Enable accounts

Copy .env.example to .env in the same folder as package.json. On Windows PowerShell run `Copy-Item .env.example .env`. On macOS or Linux run `cp .env.example .env`. Restart npm start after changing settings.

Set MONGODB_URI to a local database such as `mongodb://127.0.0.1:27017/static_music` or the driver URI from MongoDB Atlas. For Atlas, create a database user limited to the app database, allow the server IP, URL-encode special characters in the password and add /static_music before the query string. Use the exact APP_URL in your browser, including the port.

Choose Sign in → Create account. Sessions last seven days. Signing in replaces the previous session for that account. MongoDB holds identity, salted password hashes for email users, session and recovery hashes and library metadata. No audio, artwork or stream URLs are saved in MongoDB. Limits are 40 playlists, 300 tracks per playlist, 300 likes and 30 recent tracks.

## 3. Optional integrations

- **Google login** — In Google Cloud configure Google Auth Platform branding and audience. Create an OAuth Web application client. Add http://localhost:3000 and your deployed HTTPS origin to Authorized JavaScript origins as applicable. Set GOOGLE_CLIENT_ID to the web client ID ending in .apps.googleusercontent.com. No Google client secret is used. The button appears after MongoDB and this ID are configured. Google identities are separate from password accounts even with the same email.
- **Forgot password** — For local testing without SMTP, request a reset for an existing password account and copy the single-use link from the server terminal. It expires in 15 minutes. For delivery configure SMTP_HOST, SMTP_PORT (587 with STARTTLS or 465 with implicit TLS), SMTP_USER, SMTP_PASS and SMTP_FROM with a verified sender. Use an app password if required by the provider. Production requires SMTP for recovery. Google users recover access through Google.
- **Online music** — Register an application at https://devportal.jamendo.com/ and set JAMENDO_CLIENT_ID. Review the provider terms and individual licenses for your use before deployment. The Online music tab supports guest listening, search and genre filters. Type in Discover for local results or press Enter to submit an online search when enabled. Express fetches up to 30 results from the Jamendo tracks API and the browser plays the provider stream directly. Tracks link to Jamendo and the options dialog links to license information when available. Availability, playback and quotas depend on the provider. This is an independent catalog. See https://developer.jamendo.com/v3.0/tracks.

Keep .env private. Only use development mode on a trusted local computer since reset links may appear in the terminal.

## 4. Deploy

Use a Node web service with Node 24, build command `npm ci --omit=dev` and start command `npm start`. Set NODE_ENV=production, APP_URL to the public HTTPS origin, MONGODB_URI and the integration variables in the host dashboard. Use the host-provided PORT. Configure TRUST_PROXY=1 only if exactly one trusted reverse proxy separates the server from visitors. Update Google origins and Atlas network access. Verify the SMTP sender and test recovery. Use a shared rate-limit store before scaling beyond one server. Concurrent library saves use the last write.

## 5. Tests and project map

Run `npm test` with a standalone test MongoDB on 127.0.0.1:27017. The test creates and drops a uniquely named test database. TEST_MONGO may specify another local base URI without a database, trailing slash or query. TEST_PORT defaults to 3419. Tests cover registration, login, access control, library validation and persistence, reset reuse, session invalidation and a mocked Jamendo response. Live Google, SMTP and Jamendo calls require your credentials.

- server.js — Express API, accounts, mail, provider adapter and static assets
- public/index.html, style.css, app.js — responsive UI, HTML audio controls and library interactions
- public/audio and public/*.webp — demo tracks and artwork
- test.js — integration test using Node's test runner
- package-lock.json — pinned dependency tree

Manrope is served from @fontsource-variable/manrope. Icons are from lucide-static. Both packages include license files in node_modules.
