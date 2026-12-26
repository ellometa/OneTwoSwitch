# Lobby, match flow and fake phones

## Phones only (no laptop)
1. One phone turns on its hotspot, opens the app and taps **Host a game**. The others join that Wi-Fi,
   type the address it shows and tap Connect. Three phones are needed.
2. Two play; the third is the judge. Set it down: it shows the big screen in landscape and plays the beep.
   Pairs go 1v2, 1v3, 2v3, so the judge is 3, then 2, then 1. In the menu the host phone shows the screen.
3. The judge's volume buttons set the beep volume. Speaker delay is under Settings on the judge screen.
4. The host phone runs the game even while its owner plays. Closing the app there ends it for everyone.
5. **Setup** (top right, or bottom right on the judge screen) has Host, Join and Leave at any time between rounds.
6. On Android 17 or later, allow "find devices on the local network" when asked, or others cannot join.

The app packs the lobby page from `server/web`, so building it needs Node and `npm install` in `server/`.

## Run it on a laptop
    cd server && npm start

- Big screen: open `http://<mac-ip>:8080/lobby` full screen and click once (this turns on sound).
- The menu shows the address to type on the phones, who has joined, and one card per game. A line at the bottom always says what happens next.
- Phones: the same address without `/lobby`, then install the app as before.
- Keys on the lobby page: `1` Quick Draw, `2` Samurai, `3` Zen, `Space` continue, `R` restart the round
  (undoes a counted round too), `Esc` menu, `D` diagnostics, `-` and `=` change the speaker delay by 5 ms.

## Play without phones
With the server running, in another terminal:

    cd server && npm run fake -- quickDraw      # or samurai, zen

Two pretend phones with their own clocks sync, tap Ready and play a whole match, so you can watch the lobby.

## Rules the code uses
Quick Draw and Zen are best of 3. Samurai is 4 rounds, each player defends twice, then extra pairs of
rounds until the totals differ. Both phones tap Ready each round, a 3-2-1 countdown follows, results
move on after 5 s (a replay after 2 s). If a phone drops during a round, the round is cancelled and
scores stay.

## Open choices (marked TODO(open) in the code)
- Samurai counts only the first clap of a round.
- Nobody flicking for 3 s, or no swing for 6 s, replays the round.
- Zen calm meter scale (`ZEN_CALM_SCALE`) is a guess until real runs.

## Dropped connections
- Server pings every second and drops a socket silent for 2 s (`HEARTBEAT_*` in `config.ts`). The phone pings too and retries every 0.5 s until you press Disconnect.
- A returning phone asks for its old seat. The lobby shows "Player N reconnecting…" and pauses. Scores stay.
- When it is back: the phone re-syncs, both tap Ready, the round starts over.
- Check by hand: turn one phone's Wi-Fi off for 3 s mid-round, then on. Tested only with fake phones so far (`DROP=1 npm run fake -- quickDraw`).

## Not built yet
Phone-microphone speaker calibration (the delay is a number you set with `-` and `=`; it is saved in
`server/data/calibration.json`), battery in diagnostics, stretch games.
