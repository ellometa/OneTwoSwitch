// All TUNABLE server numbers live here.
export const PORT = Number(process.env.PORT ?? 8080);
export const SYNC_KEEP_FRACTION = 0.2; // share of lowest-rtt samples kept
export const SYNC_WARN_UNCERTAINTY_MS = 10;
export const FLASH_LEAD_MS = 2000; // step 2 test: how far ahead the flash is scheduled

// Quick Draw
export const CUE_MIN_MS = 2000;
export const CUE_MAX_MS = 5000;
export const MIN_REACTION_MS = 80; // faster than this is a false start
// Quick Draw: the barrel (top edge) must be within this many degrees of level when the shot is fired.
// Rest is hanging straight down. Widen it if players find it too hard.
export const CONE_HALF_ANGLE_DEG = 22.5;
export const TIE_WINDOW_MS = 5;
export const FLICK_TIMEOUT_MS = 3000; // TODO(open): nobody fires, replay the round

// Samurai
export const SWING_LIMIT_MS = 6000; // TODO(open): no swing in time, replay the round
export const CLAP_WINDOW_MS = 300;
export const MAX_POINTS = 10;
export const SAMURAI_ROUNDS = 4; // TODO(open): spec default, each player defends twice

// Zen
export const ZEN_DURATION_MS = 20_000;
export const ZEN_MISMATCH = 0.2; // flag if final and streamed motion differ by more than this share

// How long to wait for a slower message before deciding a round
export const DECIDE_GRACE_MS = 500;

// Heartbeat: the server pings every beat and drops a connection silent for longer than the limit
export const HEARTBEAT_MS = 1000;
export const HEARTBEAT_SILENCE_MS = 2000;

// Match flow
export const COUNTDOWN_MS = 3000;
export const RESULT_MS = 5000;
export const QUICKDRAW_RESULT_MS = 10000; // longer: the lobby replays both phones' motion
export const REPLAY_MS = 2000;
export const WINS_NEEDED = 2; // best of 3
export const SPEAKER_DELAY_STEP_MS = 5;
export const SPEAKER_DELAY_MAX_MS = 300;
export const ZEN_CALM_SCALE = 15; // TODO(open): motion total where the calm meter hits empty, tune from real runs
