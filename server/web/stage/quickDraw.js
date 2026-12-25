// Quick Draw backdrop: a muddy duel street with two home-built western water six-shooters.
// Contract: export default (kit, renderer) => ({ scene, camera, update(dt, state, time) })
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const DEG = Math.PI / 180;
const TAN_H = 0.55; // half horizontal field of view at 16:9 and narrower
const CAM_Z = 9;
const HERO_Z = 0.6;
const PIVOT_Y = 1.22;
const HERO_X = 2.72;
const HERO_SCALE = 1.3;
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
  // polished walnut for the grips (UVs of the extruded grip are in world units)
  const walnutTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = "#8a4a24";
    g.fillRect(0, 0, w, h);
    const q = rng(17);
    for (let i = 0; i < 130; i++) {
      g.strokeStyle = ["#3d1c0ccc", "#b8713a88", "#5a2b12aa"][(q() * 3) | 0];
      g.lineWidth = 1 + q() * 4;
      const x = q() * w;
      g.beginPath();
      g.moveTo(x, 0);
      g.bezierCurveTo(x + 40 * q() - 20, h * 0.33, x + 40 * q() - 20, h * 0.66, x, h);
      g.stroke();
    }
  });
  walnutTex.repeat.set(2.2, 2.2);
  walnutTex.rotation = -0.45;

  // every label, name tag and phone screen lives in one atlas, so they share one material
  const rects = {};
  const atlas = canvasTex(1024, 1024, (g) => {
    const q = rng(61);
    const tape = (key, x, y, w, h, text, sub, ink = "#17140f") => {
      rects[key] = [x, y, w, h];
      g.save();
      g.translate(x, y);
      g.fillStyle = "#e4d8ae";
      g.beginPath();
      g.moveTo(14, 8);
      for (let i = 14; i <= w - 14; i += 40) g.lineTo(i, 6 + q() * 6);
      for (let i = 8; i <= h - 8; i += 16) g.lineTo(w - 6 - q() * 14, i);
      for (let i = w - 14; i >= 14; i -= 40) g.lineTo(i, h - 6 - q() * 6);
      for (let i = h - 8; i >= 8; i -= 16) g.lineTo(6 + q() * 14, i);
      g.fill();
      g.fillStyle = ink;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = `bold ${sub ? 70 : 86}px "Marker Felt", "Comic Sans MS", cursive`;
      g.fillText(text, w / 2, sub ? h * 0.39 : h * 0.53, w - 50);
      if (sub) (g.font = '36px "Marker Felt", "Comic Sans MS", cursive'), g.fillText(sub, w / 2, h * 0.77, w - 60);
      g.restore();
    };
    tape("sign", 0, 0, 512, 160, "DUEL ST.", "no running (mud)");
    tape("name0", 512, 170, 512, 160, "MUDSLINGER", "do not lick");
    tape("name1", 0, 340, 512, 160, "SOAKSLINGER", "v2 (final)");
    tape("beans", 512, 340, 512, 160, "BEANS", null, "#7a1f14");
    for (const [i, x] of [0, 512].entries()) {
      rects[`p${i}`] = [x, 512, 256, 160];
      g.fillStyle = "#fff";
      g.textAlign = "center";
      g.textBaseline = "alphabetic";
      g.font = "bold 90px Menlo, monospace";
      g.fillText(`P${i + 1}`, x + 128, 600);
      g.font = "30px Menlo, monospace";
      g.fillText("> armed_", x + 128, 650);
    }
  });
  atlas.wrapS = atlas.wrapT = THREE.ClampToEdgeWrapping;
  const labels = new THREE.MeshStandardMaterial({ map: atlas, alphaTest: 0.5, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2 });
  function onAtlas(geo, key) {
    const [x, y, w, h] = rects[key];
    const uv = geo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (x + uv.getX(k) * w) / 1024, 1 - (y + (1 - uv.getY(k)) * h) / 1024);
    return geo;
  }
  const tag = (key, w, h) => onAtlas(new THREE.PlaneGeometry(w, h), key);

  // ---------- materials ----------
  const wood = material({ map: woodTex, bumpMap: woodTex, bumpScale: 3, roughness: 0.82, dirt: { amount: 0.35, height: 0.7, scale: 0.8 } });
  const walnut = material({ map: walnutTex, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12 });
  const card = material({ map: cardTex, bumpMap: cardTex, bumpScale: 1.5, roughness: 0.88 });
  const tin = material({ map: rustTex, metalness: 0.75, roughness: 0.34 });
  const mud = material({ color: 0x3a2716, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.2, sss: { color: 0x5a3416, strength: 0.2 } });
  // one vertex-coloured material per finish keeps draw calls down
  const metal = material({ vertexColors: true, metalness: 0.9, roughness: 0.27, clearcoat: 0.6, clearcoatRoughness: 0.15 });
  const matte = material({ vertexColors: true, roughness: 0.62 });
  const distant = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  const GUN = [metal, 0x454a55], DRUM = [metal, 0x6a707c], DARK = [metal, 0x23252b], BORE = [metal, 0x050506], BRASS = [metal, 0xe0ab48], STEEL = [metal, 0x8d9296];
  const TAPE = [matte, 0x222327], ZIP = [matte, 0xe9e6dc], WIRE = [matte, 0xd9b21f], LEATHER = [matte, 0x6b3a1c], BLACK = [matte, 0x0b0c0f];

  // ---------- merge helper: one mesh per material ----------
  const dummy = new THREE.Object3D();
  function builder() {
    const buckets = new Map();
    return {
      add(geo, spec, p = [0, 0, 0], rot = [0, 0, 0], s = [1, 1, 1], base = null) {
        const [mat, tint] = Array.isArray(spec) ? spec : [spec];
        let g = geo.index ? geo.toNonIndexed() : geo.clone();
        dummy.position.set(...p);
        dummy.rotation.set(...rot);
        dummy.scale.set(...s);
        dummy.updateMatrix();
        g.applyMatrix4(dummy.matrix);
        if (base) g.applyMatrix4(base);
        if (tint !== undefined) {
          const c = new THREE.Color(tint), n = g.attributes.position.count;
          g.setAttribute("color", new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, k) => [c.r, c.g, c.b][k % 3]), 3));
        }
        if (!buckets.has(mat)) buckets.set(mat, []);
        buckets.get(mat).push(g);
      },
      into(parent, cast = true, receive = cast) {
        for (const [mat, list] of buckets) {
          const m = new THREE.Mesh(mergeGeometries(list), mat);
          // VSM also draws receivers into the shadow map, so decals and far things opt out of both
          m.castShadow = cast && !mat.alphaTest;
          m.receiveShadow = receive && !mat.alphaTest;
          m.matrixAutoUpdate = false;
          parent.add(m);
        }
        return parent;
      },
    };
  }
  const box = (w, h, d, round = 0.02) => new RoundedBoxGeometry(w, h, d, 1, Math.min(round, w / 2.1, h / 2.1, d / 2.1));
  const cyl = (a, b, h, n = 16, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open);
  const tube = (pts, rad, seg = 24) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), seg, rad, 6);
  const ring = (rad, thick) => new THREE.TorusGeometry(rad, thick, 6, 24);
  const X = [0, 0, Math.PI / 2]; // lay a cylinder along x
  /** A side-view outline extruded to thickness `depth`, centred on z. */
  function plate(shape, depth, bevel = 0.012) {
    const geo = new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
    geo.translate(0, 0, -(depth - bevel * 2) / 2);
    return geo;
  }
  const poly = (...pts) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));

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
    for (const [y, rad] of [[0.14, 0.395], [0.8, 0.398]]) set.add(ring(rad * s, 0.018), STEEL, [x, y * s - 0.08, z], [Math.PI / 2, 0, 0]);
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
  set.add(tag("sign", 1.5, 0.47), labels, [-5.15, 2.6, -3.16], [0, 0, -0.05]);
  // stones and clods near the heroes
  const pebble = lump(1, { detail: 5, bumpiness: 0.3, seed: 4 });
  for (let i = 0; i < 90; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * (1.6 + r() * 3.6), z = -1.6 + r() * 3.6, s = 0.03 + r() ** 2 * 0.11;
    set.add(pebble, mud, [x, groundY(x, z) + s * 0.25, z], [r(), r() * 6, r()], [s, s * 0.6, s]);
  }
  // loose planks
  for (const [x, z, a] of [[-1.9, -1.2, 0.5], [2.2, -1.5, -0.35], [3.9, 1.3, 1.1]])
    set.add(box(1.5, 0.05, 0.2), wood, [x, groundY(x, z) + 0.02, z], [0.03, a, 0.05]);

  // distant street: false-front shacks, water tower, poles. Hazed by the fog, no shadows.
  const far = builder();
  const shadow = [distant, 0x2b1d13], shade2 = [distant, 0x4d3522], dark = [distant, 0x0c0907];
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
  far.add(new THREE.ConeGeometry(1.5, 0.9, 14), shadow, [-4.6, 6.5, -22]);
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
  for (let i = 0; i < 9; i++) far.add(lump(1, { detail: 8, bumpiness: 0.2, seed: 20 + i }), shade2, [-36 + i * 9 + r() * 4, -1.2, -44 - r() * 6], [0, r() * 6, 0], [8, 3 + r() * 3, 4]);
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
  const wraps = instanced(onAtlas(wrap, "beans"), labels, 6);
  wraps.castShadow = wraps.receiveShadow = false;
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

  // ---------- hero six-shooters ----------
  // side-view outlines, x forward along the barrel, y up, pivot at the origin
  const frameShape = poly([-0.3, -0.1], [-0.2, -0.14], [0.24, -0.14], [0.34, -0.06], [0.34, 0.27], [0.28, 0.3], [-0.2, 0.3], [-0.3, 0.22]);
  frameShape.holes.push(new THREE.Path([[-0.15, -0.09], [0.22, -0.09], [0.22, 0.25], [-0.15, 0.25]].map(([x, y]) => new THREE.Vector2(x, y))));
  const gripShape = new THREE.Shape();
  gripShape.moveTo(-0.2, 0.2);
  gripShape.bezierCurveTo(-0.46, 0.14, -0.45, -0.18, -0.66, -0.44);
  gripShape.quadraticCurveTo(-0.6, -0.58, -0.42, -0.55);
  gripShape.bezierCurveTo(-0.34, -0.36, -0.24, -0.24, -0.2, -0.1);
  const hammerShape = poly([-0.29, 0.2], [-0.21, 0.27], [-0.28, 0.34], [-0.39, 0.44], [-0.45, 0.4], [-0.36, 0.32], [-0.38, 0.2]);
  const sightShape = poly([1.24, 0.22], [1.36, 0.22], [1.33, 0.32], [1.3, 0.32]);
  const octagon = cyl(0.075, 0.075, 1.08, 8).toNonIndexed();
  octagon.computeVertexNormals(); // flat facets catch the light

  // fluted revolver cylinder, axis along x; the flutes are darker so they read at a distance
  const drumShape = new THREE.Shape();
  for (let k = 0; k <= 72; k++) {
    const a = (k / 72) * Math.PI * 2;
    const rad = 0.17 - 0.035 * Math.sqrt(Math.max(0, Math.cos(a * 6)));
    drumShape[k ? "lineTo" : "moveTo"](Math.cos(a) * rad, Math.sin(a) * rad);
  }
  const drumParts = builder();
  drumParts.add(plate(drumShape, 0.34), DRUM, [0, 0, 0], [0, Math.PI / 2, 0]);
  drumParts.add(cyl(0.172, 0.172, 0.07, 24), GUN, [-0.13, 0, 0], X);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    drumParts.add(cyl(0.038, 0.038, 0.02, 10), BRASS, [-0.172, Math.cos(a) * 0.1, Math.sin(a) * 0.1], X);
    drumParts.add(cyl(0.035, 0.035, 0.012, 10), BORE, [0.172, Math.cos(a) * 0.1, Math.sin(a) * 0.1], X);
  }
  const drumGeo = drumParts.into(new THREE.Group()).children[0].geometry;
  {
    const p = drumGeo.attributes.position, c = drumGeo.attributes.color;
    for (let k = 0; k < p.count; k++) {
      const rad = Math.hypot(p.getY(k), p.getZ(k));
      if (rad > 0.11 && rad < 0.155 && p.getX(k) > -0.09) c.setXYZ(k, c.getX(k) * 0.3, c.getY(k) * 0.3, c.getZ(k) * 0.3);
    }
  }

  const heroes = [0, 1].map((i) => hero(i));
  function hero(i) {
    const face = i ? -1 : 1; // which local z looks at the camera
    const flip = i ? Math.PI : 0;
    const q = rng(100 + i);
    const paint = material({ color: 0xffffff, map: tapeTex, bumpMap: tapeTex, bumpScale: 1.5, roughness: 0.38, clearcoat: 0.6 });

    const root = new THREE.Group();
    root.position.set(i ? HERO_X : -HERO_X, 0, HERO_Z);
    root.rotation.y = flip;
    root.scale.setScalar(HERO_SCALE);
    root.updateMatrix();
    scene.add(root);

    // the stand never moves, so it is baked into the static set
    const at = (geo, spec, p, rot, s) => set.add(geo, spec, p, rot, s, root.matrix);
    const postZ = -face * 0.25;
    at(cyl(0.33, 0.27, 0.42, 20, true), STEEL, [0, 0.16, 0]);
    at(ring(0.33, 0.022), BRASS, [0, 0.37, 0], [Math.PI / 2, 0, 0]);
    at(box(0.14, PIVOT_Y - 0.02, 0.12), wood, [0, (PIVOT_Y - 0.02) / 2, postZ], [0, 0.2, 0]);
    at(box(0.07, 0.75, 0.07), wood, [0.17, 0.55, postZ], [0, 0, 0.55]);
    for (let k = 0; k < 9; k++) at(pebble, mud, [Math.cos(k * 2.4) * 0.19 * (k / 9 + 0.3), 0.33, Math.sin(k * 2.4) * 0.19], [q(), q(), q()], [0.11, 0.09, 0.11]);
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * 6.28;
      at(pebble, mud, [Math.cos(a) * 0.34, 0, Math.sin(a) * 0.34], [q(), q() * 6, q()], [0.11 + q() * 0.08, 0.06, 0.11 + q() * 0.08]);
    }
    at(cyl(0.045, 0.045, 0.4, 10), STEEL, [0, PIVOT_Y, -face * 0.09], [Math.PI / 2, 0, 0]);
    at(tag(`name${i}`, 0.56, 0.175), labels, [0, 0.13, face * 0.39], [0, flip, i ? -0.05 : 0.05]);
    // taped-on phone below the gun, its wire trailing into the mud
    at(box(0.36, 0.23, 0.04, 0.03), BLACK, [0.02, 0.6, -face * 0.15], [0, 0, 0.05]);
    at(tag(`p${i}`, 0.3, 0.19), labels, [0.02, 0.6, -face * 0.118], [0, flip, i ? -0.05 : 0.05]);
    for (const [x, a] of [[-0.14, 0.2], [0.18, -0.15]]) at(box(0.06, 0.3, 0.012, 0.004), TAPE, [x, 0.6, -face * 0.122], [0, 0, a]);
    at(tube([[0.18, 0.55, -face * 0.14], [0.34, 0.42, face * 0.1], [0.45, 0.1, face * 0.25], [0.9, 0.0, face * 0.1]], 0.013), WIRE);
    // leather holster hanging on the outer side, brass-studded
    const holster = poly([-0.13, 0.2], [0.12, 0.2], [0.11, -0.02], [0.04, -0.34], [-0.06, -0.34], [-0.12, -0.02]);
    at(plate(holster, 0.09, 0.02), LEATHER, [-0.43, 0.3, face * 0.05], [0, 0, -0.22]);
    at(box(0.3, 0.05, 0.11, 0.015), LEATHER, [-0.4, 0.45, face * 0.05], [0, 0, -0.22]);
    for (const [x, y] of [[-0.48, 0.47], [-0.33, 0.43], [-0.44, 0.24], [-0.46, 0.06]]) at(cyl(0.022, 0.022, 0.02, 10), BRASS, [x, y, face * 0.11], [Math.PI / 2, 0, 0]);
    // bandolier draped round the bucket
    const belt = new THREE.QuadraticBezierCurve(new THREE.Vector2(-0.34, 0.39), new THREE.Vector2(0.02, 0.2), new THREE.Vector2(0.34, 0.39));
    for (let k = 0; k <= 12; k++) {
      const t = k / 12, p = belt.getPoint(t), d = belt.getTangent(t), a = Math.atan2(d.y, d.x);
      at(box(0.1, 0.11, 0.035, 0.008), LEATHER, [p.x, p.y, face * 0.34], [0, 0, a]);
      if (k % 2) at(cyl(0.022, 0.022, 0.12, 8), BRASS, [p.x, p.y, face * 0.37], [0, 0, a]);
    }

    const pivot = new THREE.Group();
    pivot.position.y = PIVOT_Y;
    root.add(pivot);
    const kick = new THREE.Group();
    pivot.add(kick);

    const gun = builder();
    gun.add(plate(frameShape, 0.13), GUN);
    gun.add(octagon, GUN, [0.86, 0.17, 0], X);
    gun.add(cyl(0.092, 0.092, 0.06, 16), BRASS, [1.39, 0.17, 0], X); // muzzle crown
    gun.add(cyl(0.048, 0.048, 0.01, 12), BORE, [1.424, 0.17, 0], X);
    gun.add(plate(sightShape, 0.035, 0.006), BRASS);
    // ejector rod in its sleeve under the barrel
    gun.add(cyl(0.038, 0.038, 0.66, 12), DARK, [0.66, 0.055, face * 0.03], X);
    gun.add(cyl(0.02, 0.02, 0.22, 8), STEEL, [1.08, 0.055, face * 0.03], X);
    gun.add(cyl(0.042, 0.042, 0.05, 12), BRASS, [1.19, 0.055, face * 0.03], X);
    gun.add(box(0.06, 0.16, 0.09), GUN, [0.98, 0.11, 0]);
    gun.add(plate(hammerShape, 0.07, 0.01), DARK); // cocked
    gun.add(ring(0.105, 0.017), BRASS, [-0.08, -0.19, 0]);
    gun.add(tube([[-0.06, -0.13, 0], [-0.085, -0.19, 0], [-0.05, -0.245, 0]], 0.018, 10), DARK);
    gun.add(plate(gripShape, 0.17, 0.035), walnut);
    gun.add(tube([[-0.21, 0.23, 0], [-0.39, 0.1, 0], [-0.47, -0.16, 0], [-0.69, -0.45, 0]], 0.028, 18), BRASS); // backstrap
    gun.add(box(0.3, 0.05, 0.18, 0.015), BRASS, [-0.54, -0.55, 0], [0, 0, 0.16]); // butt plate
    for (const [x, y, rad] of [[-0.36, 0.0, 0.045], [0.28, 0.06, 0.028], [-0.24, 0.16, 0.022]]) {
      gun.add(cyl(rad, rad, 0.02, 14), BRASS, [x, y, face * 0.09], [Math.PI / 2, 0, 0]);
      gun.add(box(rad * 1.4, 0.008, 0.006, 0.002), DARK, [x, y, face * 0.102], [0, 0, q() * 3]);
    }
    // hackathon repairs: team-coloured gaffer on grip and barrel, a zip tie
    gun.add(box(0.31, 0.13, 0.2, 0.025), paint, [-0.465, -0.29, 0], [0, 0, -0.62]);
    gun.add(cyl(0.089, 0.089, 0.17, 8), paint, [0.54, 0.17, 0], X);
    gun.add(box(0.11, 0.035, 0.2, 0.01), paint, [0.0, 0.29, 0]);
    gun.add(ring(0.092, 0.01), ZIP, [0.76, 0.14, 0], [0, Math.PI / 2, 0]);
    gun.add(box(0.014, 0.12, 0.012, 0.003), ZIP, [0.76, 0.27, face * 0.03], [face * 0.4, 0, 0.35]);
    gun.into(kick);

    const drum = new THREE.Mesh(drumGeo, metal);
    drum.position.set(0.035, 0.08, 0);
    drum.castShadow = true;
    kick.add(drum);

    const muzzle = new THREE.Object3D();
    muzzle.position.set(1.43, 0.17, 0);
    kick.add(muzzle);

    // mud thrown in the loser's face
    const splatB = builder();
    for (let k = 0; k < 30; k++) {
      const s = 0.016 + q() ** 2 * 0.045;
      splatB.add(pebble, mud, [-0.3 + q() * 1.1, -0.04 + q() * 0.26, face * (0.09 + q() * 0.08)], [q() * 0.3, q() * 0.3, q() * 3], [s, s * (0.6 + q()), s * 0.3]);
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
    const cloth = new THREE.Mesh(clothGeo, paint); // the flag group always turns its front to the camera
    cloth.position.y = 2.72;
    cloth.scale.set(1.3, 1.3, 1);
    flag.add(pole, cloth);
    flag.position.set(-0.75, 0, postZ);
    flag.rotation.y = flip;
    root.add(flag);

    // burst particles live in world space
    const drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), paint, DROPS);
    const clods = new THREE.InstancedMesh(lump(1, { detail: 5, bumpiness: 0.35, seed: 12 }), mud, CLODS);
    for (const m of [drops, clods]) (m.frustumCulled = false), (m.visible = false), scene.add(m);
    const seeds = Array.from({ length: DROPS }, () => ({ a: r(), b: r(), c: r() * 2 - 1, d: r() * 2 - 1, s: r() }));

    return {
      face, root, pivot, kick, drum, muzzle, splat, flag, cloth, drops, clods, seeds, paint,
      color: "",
      angle: -30,
      win: 0,
      lose: 0,
      from: V(), // muzzle position and direction at the moment of firing
      dir: V(),
      target: V(),
      last: 0,
      fired: false,
    };
  }
  set.into(scene, true);

  // ---------- per frame ----------
  const tmp = V(), end = V(), quat = new THREE.Quaternion();
  const flash = new THREE.AmbientLight(0xfff3d8, 0);
  scene.add(flash);
  let tension = 0;
  let aspect = 0;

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
        h.paint.color.set(h.color);
      }
      const over = state.phase === "result" || state.phase === "match";
      const won = over && (state.winnerSide === i + 1 || state.winnerSide === 3);
      const lost = over && state.winnerSide === 2 - i;
      h.win += ((won ? 1 : 0) - h.win) * Math.min(1, dt * 5);
      h.lose += ((lost ? 1 : 0) - h.lose) * Math.min(1, dt * 4);

      const shot = state.shot[i];
      const age = shot ? shot.age : 99;
      const recoil = age >= 0 && age < 0.8 ? Math.exp(-age * 9) * Math.min(1, age * 40 + 0.3) : 0;
      const idle = -16 + Math.sin(time * 1.3 + i * 2.1) * 5;
      let want = state.aim[i] ?? (won ? 24 + Math.sin(time * 5) * 7 : lost ? -72 : idle);
      // snap when a shot starts, so the jet leaves the barrel where the replay points it
      const starting = age >= 0 && age < 1.8 && (!h.fired || age < h.last);
      h.angle += (want - h.angle) * (starting ? 1 : Math.min(1, dt * 12));
      const tremble = tension * Math.sin(time * 37 + i * 3) * 0.5;
      h.pivot.rotation.z = (h.angle + recoil * 24 + tremble) * DEG;
      // hanging straight down, the blaster comes forward so the barrel passes in front of the bucket
      const hang = Math.max(0, -Math.sin(h.angle * DEG)) ** 4;
      h.pivot.position.z = h.face * hang * 0.45;
      h.pivot.position.y = PIVOT_Y + hang * 0.2 + h.win * (0.12 + Math.abs(Math.sin(time * 5)) * 0.08) - h.lose * 0.1;
      h.kick.position.x = -recoil * 0.22;
      // the cylinder whirls on each shot and settles on a chamber
      h.drum.rotation.x = age < 4 ? (1 - Math.exp(-Math.max(0, age) * 4)) * Math.PI * 4 : 0;
      h.splat.visible = lost;
      h.flag.visible = h.win > 0.01;
      h.flag.scale.setScalar(Math.max(0.001, h.win));
      h.cloth.rotation.y = Math.sin(time * 6) * 0.25;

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
      wraps.setMatrixAt(c.i, dummy.matrix);
    }
    bodies.instanceMatrix.needsUpdate = wraps.instanceMatrix.needsUpdate = true;
  }

  return { scene, camera, update };
}
