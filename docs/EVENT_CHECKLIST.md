# Event checklist

## Day before (about 20 min)
1. Charge both phones and the Mac. Turn mobile data off on both phones.
2. Phone settings: battery optimisation off for the app, screen timeout long.
3. Start the network (Mac hotspot or the OnePlus 13r hotspot). Note the Mac's address: `ipconfig getifaddr en0`.
4. `cd server && npm start`. Open the printed lobby address in the browser, full screen.
5. Both phones: open the app, type the address shown on the lobby, Connect (only the first time). The lobby shows each player as "ready to play". For the sync numbers tap Setup on the phone (green GOOD = under 10 ms).
6. Press `D` on the lobby. Both phones listed, uncertainty under 10 ms.
7. Speaker delay: set with `-` and `=` (or Settings on the lobby) until the beep and flash feel together. Keep the Mac volume fixed. No Bluetooth speaker.
8. Play one round of each game. Press `Esc` to return to the menu.

## Right before visitors arrive (5 min)
1. Quiet room, Mac volume where you tuned it.
2. Both phones green, screens on, plugged in if possible.
3. Lobby on the menu screen.

## During
- `1` Quick Draw, `2` Samurai, `3` Zen, `Space` continue, `R` restart round, `Esc` menu, `D` diagnostics.
- Phone lost connection: wait. The lobby says "Player N reconnecting…", then both tap Ready.
- A round looks wrong: press `R`.
- Sync warning on the lobby: rerun step 5 above. Play continues anyway.

## Soak test (Mac only, no phones, 30 min)
```bash
cd server && npm run soak -- 30
```
Plays fake matches back to back, every other one with a dropped phone. Pass = "0 failed, 0 bad server lines, server stayed up". Close other heavy apps first.

## Real-phone tests still open
- Second phone sync (step 1) and the scheduled flash filmed with a third device (step 2).
- Detector thresholds tuned from recorded traces (`DetectorConfig`).
- Wi-Fi off for 3 s mid-round on one phone.
- 5+ different people play each game.
