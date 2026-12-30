# X2 Ultra phone remote

## Present from the website

1. Open the [X2 Ultra presentation](https://gabriel-twiggho.github.io/x2-ultra-presentation/) in Brave on your laptop. The [presenter notes](https://gabriel-twiggho.github.io/x2-ultra-presentation/notes.html) can stay on a second screen. The deck starts the relay connection only when you press **Q**.
2. Before anyone else can scan the code, press **Q** on the laptop. Scan the QR with your phone camera and open the link in the phone browser. The first phone to redeem the code takes control. A code expires in two minutes.
3. Wait for **Connected**. The QR disappears immediately. Press **Q** or **Done** to dismiss the confirmation, or wait two seconds. Press **F** for fullscreen and mirror the HDMI display.
4. **Next** and **Back** follow the existing arrow-key reveals. Tap a thumbnail to enlarge a shot. **Return to collage** closes it at the same cue. The large preview shows what the next press will reveal. **Now** and the clip buttons follow the projector.
5. **Left-click** empty stage space to advance or a clip to enlarge it. **Right-click** closes an enlarged clip or goes back.
6. When finished, press **Q** and choose **End session**.

The phone only needs internet access. If it sleeps, return to the same tab and wait for the green status. Reconnecting requests the current state without replaying commands. If you switch phones, lose the tab, reload the presenter or reach four hours, start a new pairing. Closing an unused code cancels it.

### Optional warm-up

In the laptop's **Q** panel, select **Warm up** before the talk. Scan the QR code while it loads, or press **Q** again after pairing. The laptop holds the videos and prepares the TensorBoard graphs in the current tab (about 202 MB). **Stop** keeps completed files for **Resume**. **Retry** requests only the missing items. Once paired and ready, the panel closes and the greeting fades away. Keep that tab open. Refreshing the page clears the warm-up. The phone remote and the original YouTube penguin clip still require internet.

## Rehearse the handoff

- Open [Slide 3, Step 6](https://gabriel-twiggho.github.io/x2-ultra-presentation/#slide-3-step-6) in the presenting tab. Put your phone on cellular data and press **Q** on the laptop to pair.
- Tap **Next** once for the reward change and once for the next walk. Keep going through **8a**, **8b**, **8c** and **8d**.
- At **8d**, tap **Foot slip penalty** to open the earlier run. Tap **Return to collage**, confirm **8d** is still shown, then tap **Back** to return to **8c**.
- Put the phone in airplane mode. Left-click empty space on the laptop to show **8d**. Enlarge a clip with the mouse and right-click to return to **8d**. Restore phone data and check that the remote comes back at **8d**. Use the mouse to finish the sequence.
- Press **Home** on the laptop to return to the opening photo.

## Hosted relay

The phone and laptop each connect out to the Cloudflare Worker over HTTPS and WebSockets. Neither needs a login, local server or shared network. A new room belongs to one presenting tab. It accepts a single-use QR code, then only the phone tab's random reconnect key. It forwards cue state and four actions. **Next**, **Back**, **Open clip** and **Return** all use the current cue revision. The phone fetches small stills. The video plays on the laptop.

Only the deployment machine needs Cloudflare authorization. From this directory, run `npm ci --ignore-scripts`, `npx wrangler login --scopes account:read user:read workers_scripts:write` and `npx wrangler deploy` to update the Worker. The build copies only the phone UI and preview stills. Keep credentials outside the repository. If the Worker address changes, update the relay in `../x2-ultra-presentation/pair.js`. The allowed presenter origin lives in `wrangler.jsonc`. The deployment uses [SQLite-backed Durable Objects and WebSocket hibernation on Workers Free](https://developers.cloudflare.com/durable-objects/platform/pricing/). If the relay is unavailable, dismiss the pairing dialog and continue with the keyboard or mouse.

## Optional local fallback

Double-click **Present X2.cmd** in this folder and keep its terminal open. It starts a [temporary tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) to the phone interface and opens the [local deck](http://127.0.0.1:8831/x2-ultra-presentation/) in Brave. Pair as above. Press **Ctrl+C** in the terminal when finished. If the tunnel stops, the local deck keeps working.

For a recurring event you can use a [named tunnel](https://developers.cloudflare.com/tunnel/) with a public HTTPS hostname supporting [WebSockets](https://developers.cloudflare.com/network/websockets/). Forward **only** the phone interface at `http://127.0.0.1:8832`. Keep the laptop server on `127.0.0.1:8831` private. Set `X2_PHONE_ORIGIN` to the HTTPS origin without a trailing slash and run `npm.cmd start` here. Any named tunnel credentials belong to the tunnel client.

The laptop reads slides and videos locally. The phone listener serves its own interface, authenticated stills and four control actions. The phone removes the single-use ticket from the URL fragment and stores its own random reconnect key in that tab's session storage. Closing the presenter or ending the session invalidates the pairing. The tunnel operator terminates HTTPS, so use a provider you trust.

## Local development

This laptop has Node, Brave, local npm dependencies and a verified Windows x64 tunnel client under the ignored `.tools` directory. On a fresh machine use Node 22+, run `npm ci --ignore-scripts` here and put [cloudflared](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/) on PATH. Set `BRAVE_PATH` if needed.

- `npm.cmd run present` starts the temporary tunnel and prints the local URL without opening a browser.
- `npm.cmd start` without an origin keeps both ports on loopback. The QR only works on the laptop in this mode.
- `npm.cmd run stills` rebuilds the cue and clip JPEGs after changing slides or footage.
- `npm.cmd test` runs local session checks followed by a two-context Brave rehearsal. Stop the launcher first.
- `node test/warmup.cjs` tests the opt-in download, retry, pairing and greeting, then checks the cues and TensorBoard graphs with the presenting tab offline.
- `node test/rehearse.cjs --tunnel` repeats the core rehearsal via a temporary internet endpoint and closes it afterwards. Both browser contexts still run on one laptop.
- To check the Worker locally, run `node cloud/assets.cjs`, then `npx wrangler dev --local --ip 127.0.0.1 --port 8787 --var STAGE_ORIGIN:http://127.0.0.1:8831`. In a second terminal run `node --test test/cloud.test.cjs` and `node test/rehearse.cjs --worker`.
- After deploying the Worker, `node test/rehearse.cjs --preview` tests the new client from disk against the real site and relay. After publishing the site, `node test/rehearse.cjs --live` uses the public deck as served.
