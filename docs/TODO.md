# To do

## Later (decided, not started)
- **Speaker delay from the phone mic.** Lobby "Calibrate speaker" button plays about 10 beeps; either phone, held about 30 cm from the laptop speaker, listens and reports how late the sound is. Use Android capture timestamps and say how accurate the result is (phone mic delay is only partly reported). Compare both phones; flag a disagreement over 5 ms. Not decided yet: suggest only (operator accepts with one click) or set automatically. Replaces the manual `-` and `=` keys as the first step.

## Micro touches (small, one at a time)
- Haptic: a click when the shot registers is done. Maybe a stronger buzz, or a different one for hit and miss, or a buzz when your countdown ends.
- Phone: show "Shot registered" or the angle on the phone screen right after you shoot.
- Phone: keep the volume buttons from changing the volume everywhere in the app, not only during rounds (already so while the app is open).
- Lobby: show the beep as a clear flash plus the word "NOW".
- Lobby: short sound on hit, miss and round win.
- Lobby: show who is connected and synced at a glance before a game starts.

## Lobby flow (staged, working buttons at each stage)
1. Buttons that only show what makes sense on the current screen (menu: the three games; ready: Restart and Menu; result: Continue; match: Continue and Menu).
2. A start screen that waits for the phones, with a visible "Start" once both are connected and synced.
3. Pick a game from big cards, with a one-line rule for each.
4. Round-robin screen for 3 phones: who plays next, and a standings table.
5. Operator panel (speaker delay, diagnostics, restart) tucked into a side drawer.

## Open
- Compass heading for the Quick Draw cone (judged on up/down angle only for now).
- Phone app shows the lobby view (the server already sends the same state).
- Real styling and assets for the lobby (design comes later).
- All 3 phones in one round together (round-robin pairs only for now).
- Battery in diagnostics and the battery-optimisation prompt.
- Stretch games.

## Needs phones and a human
- Step 1 on the event network (hotspot), step 2 scheduled flash filmed with a third device.
- Tune `DetectorConfig` and the cone from real traces. Wi-Fi-off test mid-round. 5+ people play each game.
