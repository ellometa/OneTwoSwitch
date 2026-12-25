// Quick Draw backdrop: a muddy duel street with two home-built water blasters.
// Contract: export default (kit, renderer) => ({ scene, camera, update(dt, state, time) })
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const DEG = Math.PI / 180;
const TAN_H = 0.55; // half horizontal field of view at 16:9 and narrower
const CAM_Z = 9;
const HERO_Z = 0.6;
const PIVOT_Y = 1.12;
const HERO_SCALE = 1.22;
const DROPS = 110;
const CLODS = 60;

export default function create(kit, renderer) {
  const { THREE, rng, material, lump } = kit;
  const r = rng(41);
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

  const scene = kit.overcastScene(renderer, { fog: 0.023, sun: 2.7 });
  const ground = kit.mudGround({ clods: 220, puddles: 0.07, color: 0x3a2716 });
  scene.add(ground);
  ground.children[2].castShadow = ground.children[2].receiveShadow = false; // clods
  // muddier water than the shared default, so the foreground does not read as a grey sheet
  const puddle = ground.children[1].material;
  puddle.color.set(0x2a1a0c);
  puddle.envMapIntensity = 0.42;
  const groundY = ground.userData.heightAt;

  const camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.1, 500);

  // ---------- canvas textures ----------
  function canvasTex(w, h, draw) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }
  function speckle(g, w, h, n, colors, min, max, seed) {
    const q = rng(seed);
    for (let i = 0; i < n; i++) {
      g.fillStyle = colors[(q() * colors.length) | 0];
      g.beginPath();
      g.ellipse(q() * w, q() * h, min + q() ** 3 * max, min + q() ** 3 * max * 0.7, q() * 3, 0, 7);
      g.fill();
    }
  }
  const mudOn = (g, w, h, seed, amount = 1) => {
    speckle(g, w, h, 260 * amount, ["#3a2818cc", "#4d3722bb", "#2a1c10dd"], 0.6, 7, seed);
    const q = rng(seed + 1);
    for (let i = 0; i < 9 * amount; i++) {
      const x = q() * w, y = h * (0.75 + q() * 0.3);
      g.fillStyle = "#38261699";
      for (let j = 0; j < 14; j++) {
        g.beginPath();
        g.arc(x + (q() - 0.5) * 60, y + (q() - 0.5) * 28, 3 + q() * 13, 0, 7);
        g.fill();
      }
    }
  };

  const woodTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = "#77604a";
    g.fillRect(0, 0, w, h);
    const q = rng(5);
    for (let i = 0; i < 900; i++) {
      g.strokeStyle = ["#4d3b2b88", "#9a836766", "#3a2c2066", "#8a867d44"][(q() * 4) | 0];
      g.lineWidth = 0.5 + q() * 3;
      const x = q() * w, y = q() * h, len = 40 + q() * 260;
      g.beginPath();
      g.moveTo(x, y);
      g.bezierCurveTo(x + (q() - 0.5) * 14, y + len / 3, x + (q() - 0.5) * 14, y + (len * 2) / 3, x + (q() - 0.5) * 8, y + len);
      g.stroke();
    }
    speckle(g, w, h, 14, ["#2b1f15"], 3, 9, 6);
    mudOn(g, w, h, 7, 0.6);
  });
  const cardTex = canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = "#ad8a5e";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#7d5f3c2e";
    for (let x = 0; x < w; x += 9) g.fillRect(x, 0, 3, h);
    speckle(g, w, h, 1500, ["#6e522f55", "#d0b08255"], 0.5, 2, 8);
    mudOn(g, w, h, 9, 0.7);
  });
  const rustTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = "#b9bcbd";
    g.fillRect(0, 0, w, h);
    for (let y = 14; y < h; y += 22) (g.fillStyle = "#6f747766"), g.fillRect(0, y, w, 3);
    speckle(g, w, h, 500, ["#8a4a2599", "#5e321c88", "#a86a3466"], 0.5, 9, 10);
  });
  const tapeTex = canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = "#c9c9c9";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#00000022";
    for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1.5, h);
    for (let y = 0; y < h; y += 5) g.fillRect(0, y, w, 1.5);
    speckle(g, w, h, 90, ["#3a281877"], 0.5, 4, 11);
  });

  /** Masking tape with hand-written marker text. */
  function label(text, sub, ink = "#17140f") {
    const tex = canvasTex(512, 160, (g, w, h) => {
      const q = rng(text.length * 13 + 1);
      g.fillStyle = "#e4d8ae";
      g.beginPath();
      g.moveTo(14, 8);
      for (let x = 14; x <= w - 14; x += 40) g.lineTo(x, 6 + q() * 6);
      for (let y = 8; y <= h - 8; y += 16) g.lineTo(w - 6 - q() * 16, y);
      for (let x = w - 14; x >= 14; x -= 40) g.lineTo(x, h - 6 - q() * 6);
      for (let y = h - 8; y >= 8; y -= 16) g.lineTo(6 + q() * 16, y);
      g.fill();
      g.fillStyle = ink;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = `bold ${sub ? 70 : 86}px "Marker Felt", "Comic Sans MS", cursive`;
      g.fillText(text, w / 2, sub ? 62 : 84, w - 50);
      if (sub) (g.font = '36px "Marker Felt", "Comic Sans MS", cursive'), g.fillText(sub, w / 2, 124, w - 60);
      speckle(g, w, h, 50, ["#3a281866"], 0.5, 5, 12);
    });
    return new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 });
  }

  // ---------- materials ----------
  const wood = material({ map: woodTex, bumpMap: woodTex, bumpScale: 3, roughness: 0.82, dirt: { amount: 0.35, height: 0.7, scale: 0.8 } });
  const card = material({ map: cardTex, bumpMap: cardTex, bumpScale: 1.5, roughness: 0.88 });
  const tin = material({ map: rustTex, metalness: 0.75, roughness: 0.34 });
  // small parts share two vertex-coloured materials to keep draw calls down
  const metal = material({ color: 0xffffff, vertexColors: true, metalness: 0.92, roughness: 0.26, clearcoat: 0.4 });
  const plastic = material({ color: 0xffffff, vertexColors: true, roughness: 0.22, clearcoat: 1 });
  const TAPE = [plastic, 0x222327], STEEL = [metal, 0x8d9296], COPPER = [metal, 0xc47a4a], BLACK = [plastic, 0x121316], ZIP = [plastic, 0xe9e6dc], WIRE = [plastic, 0xd9b21f];
  const mud = material({ color: 0x3a2716, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.2, sss: { color: 0x5a3416, strength: 0.2 } });

  // ---------- merge helper: one mesh per material ----------
  const dummy = new THREE.Object3D();
  function builder() {
    const buckets = new Map();
    return {
      add(geo, spec, p = [0, 0, 0], rot = [0, 0, 0], s = [1, 1, 1]) {
        const [mat, tint] = Array.isArray(spec) ? spec : [spec];
        let g = geo.index ? geo.toNonIndexed() : geo.clone();
        dummy.position.set(...p);
        dummy.rotation.set(...rot);
        dummy.scale.set(...s);
        dummy.updateMatrix();
        g.applyMatrix4(dummy.matrix);
        if (tint !== undefined) {
          const c = new THREE.Color(tint), n = g.attributes.position.count;
          g.setAttribute("color", new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, k) => [c.r, c.g, c.b][k % 3]), 3));
        }
        if (!buckets.has(mat)) buckets.set(mat, []);
        buckets.get(mat).push(g);
      },
      into(parent, shadows = true) {
        for (const [mat, list] of buckets) {
          const m = new THREE.Mesh(mergeGeometries(list), mat);
          // VSM also draws receivers into the shadow map, so small and far things opt out of both
          m.castShadow = m.receiveShadow = shadows && !mat.transparent && !mat.alphaTest && !mat.emissiveMap && mat !== plastic && mat !== metal;
          parent.add(m);
        }
        return parent;
      },
    };
  }
  const box = (w, h, d, round = 0.02) => new RoundedBoxGeometry(w, h, d, 2, Math.min(round, w / 2.1, h / 2.1, d / 2.1));
  const cyl = (a, b, h, n = 20, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open);
  const tube = (pts, rad, seg = 40) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), seg, rad, 8);
  const ring = (rad, thick) => new THREE.TorusGeometry(rad, thick, 8, 32);
  const X = [0, 0, Math.PI / 2]; // lay a cylinder along x

  // ---------- static set ----------
  const set = builder();

  // fence behind the duel, two runs with a gap in the middle so the centre stays calm
  const FENCE_Z = -2.6;
  const RAIL_Y = 0.92;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const x = side * (1.35 + i * 1.05);
      set.add(box(0.17, 1.35 + r() * 0.25, 0.17, 0.04), wood, [x, 0.55, FENCE_Z], [(r() - 0.5) * 0.1, r(), (r() - 0.5) * 0.12]);
      set.add(ring(0.12, 0.014), ZIP, [x, RAIL_Y - 0.06, FENCE_Z], [Math.PI / 2, 0, 0]);
    }
    set.add(box(4.6, 0.12, 0.2, 0.03), wood, [side * 3.45, RAIL_Y, FENCE_Z + 0.02], [0, 0, side * 0.008]);
    set.add(box(4.5, 0.11, 0.07, 0.02), wood, [side * 3.45, 0.45, FENCE_Z + 0.1], [0, 0, side * -0.03]);
  }
  // barrels
  const barrelGeo = new THREE.LatheGeometry(
    [[0, 0], [0.34, 0], [0.4, 0.2], [0.43, 0.48], [0.4, 0.76], [0.34, 0.96], [0.3, 0.94], [0, 0.94]].map(([a, b]) => new THREE.Vector2(a, b)),
    28,
  );
  for (const [x, z, s] of [[-5.1, -1.5, 1.05], [5.3, -2, 1.15], [4.55, -1.2, 0.8]]) {
    set.add(barrelGeo, wood, [x, -0.08, z], [0, r() * 6, (r() - 0.5) * 0.08], [s, s, s]);
    for (const [y, rad] of [[0.14, 0.395], [0.8, 0.398]]) set.add(ring(rad * s, 0.018), tin, [x, y * s - 0.08, z], [Math.PI / 2, 0, 0]);
  }
  // cardboard crates with tape
  for (const [x, z, s, a] of [[-4.3, -0.9, 0.62, 0.4], [-4.35, -0.95, 0.42, -0.2]].map((c, i) => [c[0], c[1], c[2], c[3], i])) {
    const y = s === 0.62 ? 0.26 : 0.77;
    set.add(box(s * 1.2, s, s, 0.015), card, [x, y, z], [0, a, 0.02]);
    set.add(box(s * 0.16, s * 1.02, s * 1.02, 0.008), TAPE, [x, y, z], [0, a, 0.02]);
  }
  // hand-painted signpost
  set.add(box(0.14, 2.9, 0.14), wood, [-5.1, 1.3, -3.3], [0, 0, 0.04]);
  set.add(box(1.7, 0.56, 0.07), wood, [-5.15, 2.6, -3.2], [0, 0, -0.05]);
  set.add(new THREE.PlaneGeometry(1.5, 0.47), label("DUEL ST.", "no running (mud)"), [-5.15, 2.6, -3.16], [0, 0, -0.05]);
  // stones and clods near the heroes
  const pebble = lump(1, { detail: 7, bumpiness: 0.3, seed: 4 });
  for (let i = 0; i < 90; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * (1.6 + r() * 3.6), z = -1.6 + r() * 3.6, s = 0.03 + r() ** 2 * 0.11;
    set.add(pebble, mud, [x, groundY(x, z) + s * 0.25, z], [r(), r() * 6, r()], [s, s * 0.6, s]);
  }
  // loose planks
  for (const [x, z, a] of [[-1.9, -1.2, 0.5], [2.2, -1.5, -0.35], [3.9, 1.3, 1.1]])
    set.add(box(1.5, 0.05, 0.2), wood, [x, groundY(x, z) + 0.02, z], [0.03, a, 0.05]);
  set.into(scene);

  // distant street: false-front shacks, water tower, poles. Hazed by the fog, no shadows.
  const far = builder();
  const shadow = new THREE.MeshStandardMaterial({ color: 0x2b1d13, roughness: 1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0c0907, roughness: 0.3 });
  const shade2 = new THREE.MeshStandardMaterial({ color: 0x4d3522, roughness: 1 });
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const w = 2.6 + r() * 1.6, h = 2 + r() * 2, x = side * (3.6 + i * 2.7 + r()), z = -15 - r() * 4 + i * 0.8;
      const mat = i % 2 ? shadow : shade2;
      far.add(box(w, h, 2), mat, [x, h / 2 - 0.2, z]);
      far.add(box(w * 0.7, 0.8, 0.3), mat, [x, h + 0.15, z + 0.9]);
      far.add(box(w * 1.15, 0.12, 1), shadow, [x, h * 0.52, z + 1.4], [0.18, 0, 0]);
      for (const k of [-0.48, 0.48]) far.add(box(0.12, h * 0.55, 0.12), shadow, [x + k * w, h * 0.25, z + 1.8]);
      far.add(box(0.55, 1.1, 0.1), dark, [x, 0.4, z + 1.02]);
      for (const k of [-0.28, 0.28]) {
        far.add(box(0.42, 0.55, 0.05), dark, [x + k * w, h * 0.74, z + 1.01]);
        far.add(box(0.55, 0.07, 0.12), shadow, [x + k * w, h * 0.74 - 0.31, z + 1.05]);
        far.add(box(0.5, 0.6, 0.05), dark, [x + k * w * 1.15, 0.75, z + 1.01]);
      }
      far.add(box(w * 0.78, 0.12, 0.42), shadow, [x, h + 0.58, z + 0.9]);
    }
  }
  // water tower
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) far.add(box(0.16, 4.6, 0.16), shadow, [-4.6 + a * 0.8, 2.2, -22 + b * 0.8], [b * -0.07, 0, a * 0.07]);
  far.add(cyl(1.3, 1.3, 1.7, 18), shade2, [-4.6, 5.2, -22]);
  far.add(new THREE.ConeGeometry(1.5, 0.9, 18), shadow, [-4.6, 6.5, -22]);
  // poles and sagging wires
  for (const [x, z] of [[5.6, -7], [4.4, -13], [3.6, -21]]) {
    far.add(cyl(0.07, 0.1, 4.6, 8), shadow, [x, 2.2, z]);
    far.add(box(1, 0.08, 0.08), shadow, [x, 4.25, z]);
  }
  for (const d of [-0.42, 0.42]) {
    far.add(tube([[5.6 + d, 4.3, -7], [5 + d, 3.9, -10], [4.4 + d, 4.3, -13], [4 + d, 3.95, -17], [3.6 + d, 4.3, -21]], 0.012), shadow);
    far.add(tube([[5.6 + d, 4.3, -7], [7.5 + d, 3.9, -3], [10 + d, 4.5, 0]], 0.012), shadow);
  }
  // hills
  for (let i = 0; i < 9; i++) far.add(lump(1, { detail: 10, bumpiness: 0.2, seed: 20 + i }), shade2, [-36 + i * 9 + r() * 4, -1.2, -44 - r() * 6], [0, r() * 6, 0], [8, 3 + r() * 3, 4]);
  far.into(scene, false);

  // ---------- cans on the fence ----------
  const canProto = builder();
  canProto.add(cyl(0.13, 0.13, 0.35, 20), tin);
  for (const y of [-0.173, 0.173]) canProto.add(ring(0.13, 0.013), tin, [0, y, 0], [Math.PI / 2, 0, 0]);
  const canBody = canProto.into(new THREE.Group()).children[0].geometry;
  const wrap = new THREE.CylinderGeometry(0.133, 0.133, 0.2, 20, 1, true, -1.3, 2.6);
  const instanced = (geo, mat, n) => {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    scene.add(m);
    return m;
  };
  const bodies = instanced(canBody, tin, 6);
  const wraps = [instanced(wrap, label("BEANS", null, "#7a1f14"), 3), instanced(wrap, label("404", null, "#1d3b6e"), 3)];
  const cans = [-3.55, -2.6, -1.75, 1.75, 2.6, 3.55].map((x, i) => {
    const home = V(x, RAIL_Y + 0.235, FENCE_Z);
    const yaw = (r() - 0.5) * 0.7;
    return { i, home, yaw, spin: r() * 4 + 6, position: home.clone(), rotation: new THREE.Euler(0, yaw, 0) };
  });

  // ---------- tumbleweed ----------
  const weed = new THREE.Group();
  const twigs = builder();
  const twigMat = material({ color: 0x8a6c42, roughness: 0.9, sss: { color: 0x6b4a1c, strength: 0.25 } });
  for (let i = 0; i < 46; i++) {
    const pts = [];
    for (let j = 0; j < 5; j++) pts.push(V(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(0.2 + r() * 0.14).toArray());
    twigs.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), 14, 0.006, 3), twigMat);
  }
  twigs.into(weed);
  scene.add(weed);

  // ---------- hero blasters ----------
  const heroes = [0, 1].map((i) => hero(i));
  function hero(i) {
    const face = i ? -1 : 1; // which local z looks at the camera
    const q = rng(100 + i);
    const paint = material({ color: 0xffffff, map: tapeTex, bumpMap: tapeTex, bumpScale: 1.5, roughness: 0.42, clearcoat: 0.5 });
    const clay = material({ color: i ? 0xc98562 : 0xb9775a, roughness: 0.48, clearcoat: 0.25, clearcoatRoughness: 0.35, sss: { color: 0xb03a1c, strength: 0.3 } });
    const bottle = new THREE.MeshPhysicalMaterial({ color: 0xdfeef2, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.3, depthWrite: false });
    const juice = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.12, clearcoat: 1 });
    const screen = new THREE.MeshPhysicalMaterial({
      color: 0x050608,
      roughness: 0.06,
      clearcoat: 1,
      emissive: 0xffffff,
      emissiveMap: canvasTex(256, 128, (g, w, h) => {
        g.fillStyle = "#000";
        g.fillRect(0, 0, w, h);
        g.fillStyle = "#fff";
        g.textAlign = "center";
        g.font = "bold 62px Menlo, monospace";
        g.fillText(`P${i + 1}`, w / 2, 62);
        g.font = "22px Menlo, monospace";
        g.fillText("> armed_", w / 2, 104);
      }),
      emissiveIntensity: 0.8,
    });

    const root = new THREE.Group();
    root.rotation.y = i ? Math.PI : 0;
    root.scale.setScalar(HERO_SCALE);
    scene.add(root);

    // stand: a stake in a paint bucket full of rocks
    const stand = builder();
    stand.add(cyl(0.33, 0.27, 0.44, 24, true), STEEL, [0, 0.16, 0]);
    stand.add(ring(0.33, 0.02), STEEL, [0, 0.38, 0], [Math.PI / 2, 0, 0]);
    stand.add(cyl(0.334, 0.318, 0.14, 24, true), paint, [0, 0.2, 0]);
    stand.add(box(0.14, PIVOT_Y - 0.05, 0.14), wood, [0, (PIVOT_Y - 0.05) / 2, -face * 0.1], [0, 0.2, 0]);
    stand.add(box(0.07, 0.75, 0.07), wood, [-0.17, 0.55, -face * 0.1], [0, 0, -0.55]);
    for (let k = 0; k < 9; k++) stand.add(pebble, mud, [Math.cos(k * 2.4) * 0.19 * (k / 9 + 0.3), 0.34, Math.sin(k * 2.4) * 0.19], [q(), q(), q()], [0.11, 0.09, 0.11]);
    for (const y of [0.62, 0.72]) stand.add(box(0.17, 0.05, 0.17, 0.01), TAPE, [0, y, -face * 0.1], [0, 0.2, (q() - 0.5) * 0.15]);
    stand.add(cyl(0.05, 0.05, 0.36, 12), STEEL, [0, PIVOT_Y, -face * 0.03], [Math.PI / 2, 0, 0]);
    stand.add(new THREE.PlaneGeometry(0.44, 0.14), label(i ? "TEAM 2" : "TEAM 1"), [0, 0.2, face * 0.345], [0, i ? Math.PI : 0, 0.05]);
    stand.add(tube([[-0.05, PIVOT_Y - 0.1, face * 0.02], [-0.3, 0.75, face * 0.1], [-0.22, 0.45, face * 0.22], [-0.5, 0.05, face * 0.3], [-0.95, 0.02, face * 0.1]], 0.014), BLACK);
    stand.add(tube([[0.05, PIVOT_Y - 0.15, face * 0.04], [0.2, 0.7, face * 0.0], [0.08, 0.5, face * 0.06], [0.2, 0.36, face * 0.15]], 0.011), WIRE);
    // mud heaped round the bucket
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * 6.28;
      stand.add(pebble, mud, [Math.cos(a) * 0.34, 0, Math.sin(a) * 0.34], [q(), q() * 6, q()], [0.11 + q() * 0.08, 0.06, 0.11 + q() * 0.08]);
    }
    stand.into(root);

    // stick that reaches from the post to the pivot when the pivot swings out
    const arm = new THREE.Mesh(box(1, 0.07, 0.07), wood);
    arm.position.z = -face * 0.14;
    root.add(arm);

    const pivot = new THREE.Group();
    pivot.position.y = PIVOT_Y;
    root.add(pivot);
    const kick = new THREE.Group();
    pivot.add(kick);

    const gun = builder();
    // body: a cardboard box with coloured tape wraps
    gun.add(box(0.82, 0.3, 0.24, 0.03), card, [0.12, 0.07, 0]);
    gun.add(box(0.2, 0.312, 0.252, 0.012), paint, [-0.14, 0.07, 0]);
    gun.add(box(0.09, 0.314, 0.254, 0.01), paint, [0.42, 0.07, 0], [0, 0, 0.03]);
    gun.add(box(0.05, 0.318, 0.258, 0.008), TAPE, [0.0, 0.07, 0], [0, 0, -0.08]);
    // barrel: copper pipe, hose clamps, a funnel nozzle
    gun.add(cyl(0.07, 0.07, 0.5, 24), COPPER, [0.77, 0.1, 0], X);
    gun.add(cyl(0.095, 0.095, 0.09, 24), paint, [0.6, 0.1, 0], X);
    gun.add(cyl(0.105, 0.072, 0.14, 24, true), paint, [1.08, 0.1, 0], [0, 0, -Math.PI / 2]);
    gun.add(ring(0.105, 0.016), paint, [1.15, 0.1, 0], [0, Math.PI / 2, 0]);
    gun.add(cyl(0.06, 0.06, 0.02, 20), BLACK, [1.05, 0.1, 0], X);
    for (const x of [0.7, 0.92]) gun.add(ring(0.076, 0.011), STEEL, [x, 0.1, 0], [0, Math.PI / 2, 0]);
    // under-barrel stick brace, zip-tied
    gun.add(cyl(0.022, 0.022, 0.62, 10), wood, [0.68, -0.015, 0], X);
    for (const x of [0.62, 0.86]) {
      gun.add(ring(0.085, 0.009), ZIP, [x, 0.055, 0], [0, Math.PI / 2, 0]);
      gun.add(box(0.014, 0.09, 0.012, 0.003), ZIP, [x, 0.17, face * 0.04], [face * 0.5, 0, 0.2]);
    }
    // tank: an upturned soda bottle of coloured water, cradled on top
    gun.add(cyl(0.15, 0.15, 0.4, 28), bottle, [0.03, 0.39, 0], X);
    gun.add(new THREE.SphereGeometry(0.15, 28, 14, 0, 6.29, 0, Math.PI / 2), bottle, [-0.17, 0.39, 0], [0, 0, Math.PI / 2], [1, 0.6, 1]);
    gun.add(cyl(0.05, 0.15, 0.13, 28, true), bottle, [0.295, 0.39, 0], [0, 0, -Math.PI / 2]);
    gun.add(cyl(0.055, 0.055, 0.07, 16), paint, [0.39, 0.39, 0], X);
    gun.add(new THREE.CylinderGeometry(0.132, 0.132, 0.38, 28, 1, false, 0, Math.PI), juice, [0.03, 0.39, 0], [Math.PI / 2, 0, Math.PI / 2]);
    for (const x of [-0.11, 0.17]) gun.add(box(0.06, 0.09, 0.2, 0.01), wood, [x, 0.245, 0]);
    for (const x of [-0.11, 0.17]) gun.add(ring(0.153, 0.012), TAPE, [x, 0.39, 0], [0, Math.PI / 2, 0]);
    gun.add(tube([[0.39, 0.39, 0], [0.52, 0.42, 0], [0.62, 0.3, 0], [0.66, 0.15, 0]], 0.028), bottle);
    // phone, taped to the side
    gun.add(box(0.44, 0.235, 0.035, 0.03), BLACK, [0.16, 0.065, face * 0.14]);
    gun.add(new THREE.PlaneGeometry(0.39, 0.195), screen, [0.16, 0.065, face * 0.1585], [0, i ? Math.PI : 0, 0]);
    for (const [x, a] of [[-0.055, 0.12], [0.375, -0.1]]) gun.add(box(0.07, 0.33, 0.012, 0.004), TAPE, [x, 0.07, face * 0.162], [0, 0, a]);
    // hand-written name tag on the tail
    gun.add(new THREE.PlaneGeometry(0.42, 0.13), label(i ? "SOAKINATOR" : "MUDSLINGER", i ? "v2 (final)" : "do not lick"), [-0.3, -0.035, face * 0.135], [0, i ? Math.PI : 0, i ? -0.09 : 0.08]);
    // electronics: a little board and loose jumper wires
    gun.add(box(0.2, 0.02, 0.16, 0.005), paint, [-0.33, 0.235, 0]);
    for (let k = 0; k < 4; k++) gun.add(box(0.035, 0.03, 0.035, 0.005), k % 2 ? STEEL : BLACK, [-0.39 + k * 0.042, 0.26, (q() - 0.5) * 0.08]);
    gun.add(tube([[-0.36, 0.25, face * 0.04], [-0.5, 0.33, face * 0.1], [-0.4, 0.1, face * 0.19], [-0.15, -0.09, face * 0.14], [0.02, 0.0, face * 0.16]], 0.011), WIRE);
    gun.add(tube([[-0.3, 0.25, -face * 0.03], [-0.2, 0.55, 0], [0.0, 0.57, face * 0.08], [0.2, 0.24, face * 0.13]], 0.009), paint);
    // grip and trigger: a clay hand holds it
    gun.add(box(0.13, 0.34, 0.14, 0.04), wood, [-0.1, -0.22, 0], [0, 0, -0.25]);
    gun.add(ring(0.075, 0.012), STEEL, [0.06, -0.14, 0]);
    const cap = (rad, len) => new THREE.CapsuleGeometry(rad, len, 6, 14);
    for (let k = 0; k < 3; k++) {
      const y = -0.2 - k * 0.075, x = -0.09 - k * 0.019;
      gun.add(cap(0.04, 0.12), clay, [x + 0.04, y, face * 0.075], [0, face * 0.25, Math.PI / 2 - 0.2]);
      gun.add(cap(0.038, 0.07), clay, [x + 0.115, y - 0.008, face * 0.03], [Math.PI / 2, 0, 0]);
    }
    gun.add(tube([[-0.14, -0.1, face * 0.06], [-0.05, -0.08, face * 0.09], [0.03, -0.11, face * 0.05], [0.08, -0.15, 0]], 0.034, 20), clay); // trigger finger
    gun.add(new THREE.SphereGeometry(0.036, 14, 10), clay, [0.08, -0.15, 0]);
    gun.add(lump(0.12, { detail: 16, bumpiness: 0.08, seed: 9, squash: [0.8, 1.15, 0.9] }), clay, [-0.17, -0.23, 0]);
    gun.add(cap(0.045, 0.1), clay, [-0.14, -0.11, face * 0.09], [0, 0, -1.1]); // thumb
    gun.add(cyl(0.07, 0.085, 0.3, 18), clay, [-0.32, -0.33, 0], [0, 0, -1.0]);
    gun.add(cyl(0.095, 0.105, 0.13, 18), paint, [-0.43, -0.4, 0], [0, 0, -1.0]); // taped cuff
    // caked mud
    for (let k = 0; k < 16; k++) {
      const s = 0.012 + q() ** 2 * 0.035;
      gun.add(pebble, mud, [-0.28 + q() * 0.8, -0.075 + q() * 0.04, face * (0.08 + q() * 0.045)], [q(), q(), q()], [s * 1.5, s, s * 0.6]);
    }
    gun.into(kick);

    const muzzle = new THREE.Object3D();
    muzzle.position.set(1.17, 0.1, 0);
    kick.add(muzzle);

    // mud thrown in the loser's face
    const splatB = builder();
    for (let k = 0; k < 34; k++) {
      const s = 0.018 + q() ** 2 * 0.055;
      const x = -0.2 + q() * 0.95, y = -0.06 + q() * 0.3;
      splatB.add(pebble, mud, [x, y, face * (0.15 + q() * 0.03)], [q() * 0.3, q() * 0.3, q() * 3], [s, s * (0.6 + q()), s * 0.3]);
    }
    const splat = splatB.into(new THREE.Group(), false);
    kick.add(splat);

    // winner's pennant on a stick
    const flag = new THREE.Group();
    const pole = new THREE.Mesh(cyl(0.028, 0.028, 3, 8), wood);
    pole.position.y = 1.5;
    const clothGeo = new THREE.PlaneGeometry(0.72, 0.42, 16, 4);
    clothGeo.translate(0.36, 0, 0);
    const p = clothGeo.attributes.position;
    for (let k = 0; k < p.count; k++) p.setY(k, p.getY(k) * (1 - (p.getX(k) / 0.72) * 0.85));
    const clothMat = material({ color: 0xffffff, map: tapeTex, side: THREE.DoubleSide, roughness: 0.7, sss: { color: 0x222222, strength: 0.6 } });
    const cloth = new THREE.Mesh(clothGeo, clothMat);
    cloth.position.y = 2.72;
    cloth.scale.set(1.3, 1.3, 1);
    flag.add(pole, cloth);
    flag.position.set(-0.7, 0, -face * 0.25);
    root.add(flag);

    const glow = new THREE.PointLight(0xffffff, 0, 3.5, 1.5);
    glow.position.set(0.3, 1.9, face * 0.9);
    root.add(glow);

    // burst particles live in world space
    const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), juice, DROPS);
    const clods = new THREE.InstancedMesh(lump(1, { detail: 6, bumpiness: 0.35, seed: 12 }), mud, CLODS);
    for (const m of [drops, clods]) (m.frustumCulled = false), (m.visible = false), scene.add(m);
    const seeds = Array.from({ length: DROPS }, () => ({ a: r(), b: r(), c: r() * 2 - 1, d: r() * 2 - 1, s: r() }));

    return {
      face, root, arm, pivot, kick, muzzle, splat, flag, cloth, glow, drops, clods, seeds, screen,
      tinted: [paint, juice, clothMat],
      color: "",
      angle: -60,
      win: 0,
      lose: 0,
      from: V(), // muzzle position and direction at the moment of firing
      dir: V(),
      fired: false,
      burst: false,
    };
  }

  // ---------- per frame ----------
  const tmp = V(), end = V(), quat = new THREE.Quaternion(), white = new THREE.Color(0xffffff);
  const flash = new THREE.AmbientLight(0xfff3d8, 0);
  scene.add(flash);
  let tension = 0;
  let aspect = 0, halfW = 1;

  function particle(mesh, k, x, y, z, sx, sy, sz, vx, vy, vz) {
    dummy.position.set(x, y, z);
    dummy.scale.set(sx, sy, sz);
    if (vx === undefined) dummy.rotation.set(k, k * 2, k * 3);
    else dummy.quaternion.setFromUnitVectors(tmp.set(0, 1, 0), end.set(vx, vy, vz).normalize());
    dummy.updateMatrix();
    mesh.setMatrixAt(k, dummy.matrix);
  }

  function burst(h, age, hit, target) {
    // water jet out of the nozzle
    for (let k = 0; k < DROPS; k++) {
      const s = h.seeds[k];
      const t = age - s.a * 0.12;
      const life = 0.35 + s.b * 0.55;
      if (t < 0 || t > life) {
        particle(h.drops, k, 0, -5, 0, 0, 0, 0);
        continue;
      }
      const speed = 2 + s.s * s.s * 5;
      const vx = h.dir.x * speed + s.c * 0.7, vy = h.dir.y * speed + s.d * 0.8 + 0.3 - 6 * t, vz = h.dir.z * speed + (s.b - 0.5) * 1.6;
      const size = (0.01 + s.b * s.b * 0.045) * (1 - (t / life) ** 2);
      particle(h.drops, k, h.from.x + (h.dir.x * speed + s.c * 0.7) * t, h.from.y + (vy + 3 * t) * t, h.from.z + vz * t, size, size * 1.9, size, vx, vy, vz);
    }
    // mud: off the can when it hits, out of the ground when it misses
    const t = age - 0.1;
    for (let k = 0; k < CLODS; k++) {
      const s = h.seeds[k];
      const size = (0.02 + s.s ** 3 * 0.09) * (hit ? 0.6 : 1);
      const x = target.x + s.c * (0.15 + t * 1.1);
      const z = target.z + s.d * (0.15 + t * 0.9);
      const y = target.y + (1.2 + s.a * 2.8) * t - 4.9 * t * t;
      const floor = hit ? -0.05 : target.y - 0.03;
      if (t < 0 || age > 1.8) particle(h.clods, k, 0, -5, 0, 0, 0, 0);
      else if (y < floor) particle(h.clods, k, x, hit ? -0.05 : floor + size * 0.2, z, size * 1.3, size * 0.35, size * 1.3);
      else particle(h.clods, k, x, y, z, size, size, size);
    }
    h.drops.instanceMatrix.needsUpdate = h.clods.instanceMatrix.needsUpdate = true;
  }

  function update(dt, state, time) {
    if (camera.aspect !== aspect) {
      aspect = camera.aspect;
      // fixed width up to 16:9, then fixed height so ultrawide does not crop the props
      const tanV = TAN_H / Math.min(aspect, 16 / 9);
      camera.fov = (2 * Math.atan(tanV)) / DEG;
      camera.updateProjectionMatrix();
      halfW = tanV * aspect * (CAM_Z - HERO_Z);
      const x = Math.min(halfW * 0.6, 3.5);
      heroes.forEach((h, i) => (h.root.position.x = (i ? 1 : -1) * x));
    }

    const cue = state.cueAge;
    const jolt = cue != null && cue >= 0 && cue < 0.7 ? Math.exp(-cue * 7) : 0;
    flash.intensity = jolt * 6;
    tension += ((state.phase === "countdown" ? 1 : state.phase === "round" ? 0.7 : 0) - tension) * Math.min(1, dt * 2);
    camera.position.set(Math.sin(time * 0.13) * 0.08 + Math.sin(time * 71) * jolt * 0.06, 2.25 + Math.sin(time * 63) * jolt * 0.07, CAM_Z - tension * 0.35 - jolt * 0.3);
    camera.lookAt(0, 1.62, 0);

    // tumbleweed rolls across behind the fence now and then
    const roll = (time * (0.07 + tension * 0.03) + 0.62) % 1;
    weed.position.set(-9 + roll * 18, 0.34 + Math.abs(Math.sin(roll * 55)) * 0.22, -1.9);
    weed.rotation.z = -roll * 55;

    for (const c of cans) {
      c.position.copy(c.home);
      c.position.y += jolt * Math.abs(Math.sin((cue ?? 0) * 26 + c.spin)) * 0.14;
      c.rotation.set(0, c.yaw, 0);
    }

    for (let i = 0; i < 2; i++) {
      const h = heroes[i];
      if (h.color !== state.colors[i]) {
        h.color = state.colors[i];
        for (const m of h.tinted) m.color.set(h.color);
        h.screen.emissive.set(h.color).lerp(white, 0.35);
        h.glow.color.set(h.color);
      }
      const over = state.phase === "result" || state.phase === "match";
      const won = over && (state.winnerSide === i + 1 || state.winnerSide === 3);
      const lost = over && state.winnerSide === 2 - i;
      h.win += ((won ? 1 : 0) - h.win) * Math.min(1, dt * 5);
      h.lose += ((lost ? 1 : 0) - h.lose) * Math.min(1, dt * 4);

      const shot = state.shot[i];
      const age = shot ? shot.age : 99;
      const recoil = age >= 0 && age < 0.8 ? Math.exp(-age * 9) * Math.min(1, age * 40 + 0.3) : 0;
      const idle = -30 + Math.sin(time * 1.3 + i * 2.1) * 5;
      let want = state.aim[i] ?? (won ? 24 + Math.sin(time * 5) * 7 : lost ? -72 : idle);
      // snap when a shot starts, so the jet leaves the barrel where the replay points it
      const starting = age >= 0 && age < 1.8 && (!h.fired || age < h.last);
      h.angle += (want - h.angle) * (starting ? 1 : Math.min(1, dt * 12));
      const tremble = tension * Math.sin(time * 37 + i * 3) * 0.5;
      h.pivot.rotation.z = (h.angle + recoil * 24 + tremble) * DEG;
      // hanging straight down, the blaster swings out in front so the barrel clears the bucket
      const hang = Math.max(0, -Math.sin(h.angle * DEG)) ** 4;
      h.pivot.position.x = hang * 0.45;
      h.pivot.position.y = PIVOT_Y + hang * 0.2 + h.win * (0.12 + Math.abs(Math.sin(time * 5)) * 0.08) - h.lose * 0.1;
      const reach = h.pivot.position.x, rise = h.pivot.position.y - PIVOT_Y;
      h.arm.visible = reach > 0.03;
      h.arm.position.set(reach / 2, PIVOT_Y + rise / 2, h.arm.position.z);
      h.arm.rotation.z = Math.atan2(rise, reach);
      h.arm.scale.x = Math.max(0.001, Math.hypot(reach, rise));
      h.kick.position.x = -recoil * 0.22;
      h.root.rotation.z = (i ? -1 : 1) * h.lose * 0.07;
      h.splat.visible = lost;
      h.flag.visible = h.win > 0.01;
      h.flag.scale.setScalar(Math.max(0.001, h.win));
      h.flag.rotation.y = i ? Math.PI : 0;
      h.cloth.rotation.y = Math.sin(time * 6) * 0.25;
      h.glow.intensity = h.win * 5 + recoil * 4;

      // muzzle burst
      const live = age >= 0 && age < 1.8;
      h.drops.visible = h.clods.visible = live;
      const can = cans[i ? 1 : 4]; // the middle can on the opponent's side
      if (!shot) h.fired = false;
      if (live) {
        if (starting) {
          h.fired = true;
          h.root.updateMatrixWorld(true);
          h.muzzle.getWorldPosition(h.from);
          h.muzzle.getWorldQuaternion(quat);
          h.dir.set(1, 0, 0).applyQuaternion(quat);
        }
        h.last = age;
        if (shot.hit) end.copy(can.home);
        else end.set((i ? -1 : 1) * 1.25, 0, 1.1), (end.y = Math.max(-0.02, groundY(end.x, end.z)) + 0.02);
        burst(h, age, shot.hit, h.target.copy(end));
      }
      // a hit can stays knocked off for as long as the shot is on screen
      if (shot?.hit) {
        const t = Math.max(0, age - 0.1);
        const side = i ? -1 : 1;
        const y = can.home.y + 3.4 * t - 4.9 * t * t;
        const down = y < 0.1;
        const tl = Math.min(t, 0.93);
        can.position.set(can.home.x + side * 1.3 * tl, Math.max(0.1, y), can.home.z - 0.9 * tl);
        can.rotation.set(down ? 0 : t * 4, can.yaw, down ? Math.PI / 2 : -side * t * can.spin);
      }
    }
    for (const c of cans) {
      dummy.position.copy(c.position);
      dummy.rotation.copy(c.rotation);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bodies.setMatrixAt(c.i, dummy.matrix);
      wraps[c.i % 2].setMatrixAt(c.i >> 1, dummy.matrix);
    }
    bodies.instanceMatrix.needsUpdate = wraps[0].instanceMatrix.needsUpdate = wraps[1].instanceMatrix.needsUpdate = true;
  }
  for (const h of heroes) (h.target = V()), (h.last = 0);

  return { scene, camera, update };
}
