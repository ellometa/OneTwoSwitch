// The full-screen 3D backdrop. One scene per game; the lobby feeds it the state, it only draws.
import { createRenderer } from "./kit.js";
import * as kit from "./kit.js";
import quickDraw from "./quickDraw.js";
import samurai from "./samurai.js";
import zen from "./zen.js";

const SCENES = { quickDraw, samurai, zen };

/** State every scene gets each frame. All fields are always present. */
export const emptyState = () => ({
  phase: "menu", // menu | ready | countdown | round | result | match
  colors: ["#3b82f6", "#f59e0b"], // left player, right player
  winnerSide: 0, // 0 nobody, 1 left, 2 right (result and match screens)
  countdown: null, // seconds left, or null
  cueAge: null, // Quick Draw: seconds since the beep, or null
  aim: [null, null], // Quick Draw replay: barrel degrees above level per side, -90 hanging .. 90 up
  shot: [null, null], // per side: null or { age: seconds since it happened, hit: boolean }
  calm: [1, 1], // Zen: 1 perfectly still .. 0 shaking
  attacker: 0, // Samurai: 1 or 2 while a round runs, else 0
});

export function createStage(canvas) {
  const { renderer, render, stats } = createRenderer(canvas);
  const built = {}; // scenes are built once, on first use
  let game = "quickDraw";
  let state = emptyState();
  let last = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const s = (built[game] ??= SCENES[game](kit, renderer));
    s.update(dt, state, now / 1000);
    render(s.scene, s.camera);
  });
  return {
    stats,
    set(nextGame, nextState) {
      if (nextGame) game = nextGame;
      state = nextState;
    },
  };
}
