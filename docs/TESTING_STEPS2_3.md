# Steps 2 and 3: manual test

Run these only after step 1 passes. Start the server in your own terminal (`cd server && npm start`), then
reinstall the app on both phones from `http://<mac-ip>:8080` and connect.

## Step 2: scheduled flash
1. Film both phones side by side with a third device, in slow motion if it has it.
2. Click the server terminal and press Enter. Both phones turn yellow and vibrate 2 seconds later.
3. Repeat five times.

Pass: the two screens change within about 15 ms (at 240 fps that is under 4 frames). The server's
`acted` lines show how late each phone's own code ran; they do not include screen or motor delay.

`sensors` lines: event age should be a few ms. Seconds or more means sensor timestamps use a different
clock, which must be fixed before step 3. Rate should be 200 Hz or higher.

## Step 3: flicks and traces
1. Flick one phone ten times. "Flicks" should rise by ten, and the server should print ten `input` lines.
2. Hold it still and walk around: the count should not rise.
3. Tap "Record sensor trace", do a few flicks, swings and claps, then tap stop. The server saves a CSV
   under `docs/traces/`. These set the thresholds, which are untuned (`DetectorConfig` in `Config.kt`).
