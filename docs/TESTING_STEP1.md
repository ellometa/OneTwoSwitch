# Steps 0 and 1: manual test

## Once
1. Open Android Studio, finish the first-run wizard (it downloads the SDK; accept the licenses).
2. On each phone: Settings > About phone > tap "Build number" seven times, then enable USB debugging
   in Developer options. Plug in and tap Allow.
3. Put adb on the PATH:

       export PATH="$HOME/Library/Android/sdk/platform-tools:$PATH"

## Start the server

    cd server
    nvm use
    npm install
    npm start

It prints one URL per network address of the Mac.

## Network (go/no-go)
- Mac hotspot: System Settings > General > Sharing > Internet Sharing, share to Wi-Fi, with no internet
  source. Join it from both phones and turn mobile data off.
- Find the Mac's address while sharing is on: `ifconfig bridge100 | grep "inet "` (often 192.168.2.1).
- If the Mac refuses: turn on the OnePlus 13r hotspot, join it with the Mac and the Nord, and use the
  address the server prints.
- Check: open `http://<mac-ip>:8080` in Chrome on both phones. It must say "Connected".
- Allow Node through the macOS firewall if asked.

## Install without USB debugging
With the server running and the phone on the same network, open `http://<mac-ip>:8080` in Chrome, tap
"Download the app", open the file, and allow Chrome to install unknown apps when asked. Skip the
`adb` and `gradlew installDebug` steps. To update, download and install again.

## Without a hotspot (development only)

    adb -s <serial> reverse tcp:8080 tcp:8080

(`adb devices` lists serials.) In the app use `127.0.0.1`. USB timing is not a Wi-Fi result.

## Install on both phones

    cd android
    ./gradlew installDebug

This installs on every plugged-in phone.

## Run the check
Enter the Mac's IP, tap Connect on both phones, and leave them for two minutes.

| Uncertainty | Screen | Meaning |
|---|---|---|
| under 10 ms | green GOOD | go |
| 10 to 20 ms | amber WARNING | usable, investigate |
| over 20 ms | red BAD | use the fallback (spec section 13) |

Pass: both phones green most of the time. "Wi-Fi bound" should read yes (no is normal on the phone that
is itself the hotspot, or over USB). The server logs one `sync` line per phone every 5 seconds; keep
those lines if the numbers look bad.

Also repeat once with `npm start -- --fake-delay 30`: uncertainty should rise, and the app should keep
running.
