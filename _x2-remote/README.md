# X2 Ultra phone remote

## Present from this laptop

1. Double-click **Present X2.cmd** in this folder and keep its terminal open. It starts a temporary tunnel to the phone interface and opens the [local deck](http://127.0.0.1:8831/x2-ultra-presentation/) in Brave. You can open the [presenter notes](http://127.0.0.1:8831/x2-ultra-presentation/notes.html) on a second screen.
2. Before anyone else can scan the code, press **Q** on the laptop. Scan the QR with your phone camera and open the link in the phone browser. The first phone to redeem the code takes control. A code expires in two minutes.
3. Wait for **Connected**. The QR disappears immediately. Press **Q** or **Done** to dismiss the confirmation, or wait two seconds. Press **F** for fullscreen and mirror the HDMI display.
4. **Next** and **Back** follow the existing arrow-key reveals. Tap a thumbnail to enlarge a shot. **Return to collage** closes it at the same cue. The preview is a still of the current cue.
5. **Left-click** empty stage space to advance or a clip to enlarge it. **Right-click** closes an enlarged clip or goes back.
6. When finished, press **Q** and choose **End session**. Press **Ctrl+C** in the terminal to stop both local listeners and the temporary tunnel.

The phone only needs internet access. If it sleeps, return to the same tab and wait for the green status. Reconnecting requests the current state without replaying commands. If you switch phones, lose the tab, reload the presenter or reach four hours, start a new pairing. Closing an unused code cancels it.

## Rehearse the handoff

- With the launcher running, open [Slide 3, Step 6](http://127.0.0.1:8831/x2-ultra-presentation/#slide-3-step-6) in the presenting tab. Put your phone on cellular data and press **Q** on the laptop to pair.
- Tap **Next** once for the reward change and once for the next walk. Keep going through **8a**, **8b**, **8c** and **8d**.
- At **8d**, tap **Foot slip penalty** to open the earlier run. Tap **Return to collage**, confirm **8d** is still shown, then tap **Back** to return to **8c**.
- Put the phone in airplane mode. Left-click empty space on the laptop to show **8d**. Enlarge a clip with the mouse and right-click to return to **8d**. Restore phone data and check that the remote comes back at **8d**. Use the mouse to finish the sequence.
- Press **Home** on the laptop to return to the opening photo.

## Hosting

No portfolio deployment is required. The [temporary tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) needs no account. Cloudflare designates it for testing and development. Keep the mouse handy. If the tunnel stops, the local deck keeps working. At a break, restart the launcher, open the same cue URL and pair again.

For a recurring event you can use a [named tunnel](https://developers.cloudflare.com/tunnel/) with a public HTTPS hostname supporting [WebSockets](https://developers.cloudflare.com/network/websockets/). Forward **only** the phone interface at `http://127.0.0.1:8832`. Keep the laptop server on `127.0.0.1:8831` private. Set `X2_PHONE_ORIGIN` to the HTTPS origin without a trailing slash and run `npm.cmd start` here. Any named tunnel credentials belong to the tunnel client.

The laptop reads slides and videos locally. The phone listener serves its own interface, authenticated stills and four control actions. The phone removes the single-use ticket from the URL fragment and stores its own random reconnect key in that tab's session storage. Closing the presenter or ending the session invalidates the pairing. The tunnel operator terminates HTTPS, so use a provider you trust.

## Development

This laptop has Node, Brave, local npm dependencies and a verified Windows x64 tunnel client under the ignored `.tools` directory. On a fresh machine use Node 22+, run `npm ci --ignore-scripts` here and put [cloudflared](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/) on PATH. Set `BRAVE_PATH` if needed.

- `npm.cmd run present` starts the temporary tunnel and prints the local URL without opening a browser.
- `npm.cmd start` without an origin keeps both ports on loopback. The QR only works on the laptop in this mode.
- `npm.cmd run stills` rebuilds the cue and clip JPEGs after changing slides or footage.
- `npm.cmd test` runs local session checks followed by a two-context Brave rehearsal. Stop the launcher first.
- `node test/rehearse.cjs --tunnel` repeats the core rehearsal via a temporary internet endpoint and closes it afterwards. Both browser contexts still run on one laptop.
