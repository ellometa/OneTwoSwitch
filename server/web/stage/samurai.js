// Samurai: a rainy dojo yard. A cardboard-and-foil sword on the attacker's side, soft clay catching
// hands on the defender's. Everything is built once here; update() only moves things.
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export default function create(kit, renderer) {
  const { THREE, rng, lump, material, noiseTexture } = kit;
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const { PI, sin, cos, min, max, abs } = Math;
  const r = rng(41);
  const dummy = new THREE.Object3D();

  const scene = kit.overcastScene(renderer, { fog: 0.042, sun: 2.1 });
  scene.fog.color.set(0x48525a);
  // darker rain sky than the other arenas, so white UI text reads over it
  const sky = scene.children.find((c) => c.material?.isShaderMaterial);
  sky.material.fragmentShader = sky.material.fragmentShader.replace("mix(ground, sky,", "0.55 * mix(ground, sky,");
  const ground = kit.mudGround({ seed: 11, puddles: 0.24, clods: 700 });
  scene.add(ground);
  const heightAt = ground.userData.heightAt;
  ground.children[1].material.specularIntensity = 0.3;
  ground.children[2].material.color.set(0x2f2115);
  ground.children[2].material.roughness = 0.4;
  ground.children[2].count = 350; // triangle budget
  ground.children[2].castShadow = false;
  const camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.1, 500);
  camera.position.set(0, 3.1, 8.6);
  camera.lookAt(0, 1.1, 0);

  // ---------- small builders ----------
  const at = (geo, x, y, z, rx = 0, ry = 0, rz = 0) => (geo.rotateX(rx), geo.rotateY(ry), geo.rotateZ(rz), geo.translate(x, y, z));
  const merged = (parts, mat, parent = scene, shadow = true) => {
    const mesh = new THREE.Mesh(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))), mat);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (w, h, d, round = 0.02) => new RoundedBoxGeometry(w, h, d, 2, min(round, w / 2.1, h / 2.1, d / 2.1));
  const cyl = (a, b, h, seg = 14) => new THREE.CylinderGeometry(a, b, h, seg);
  function canvasTex(w, h, draw) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    draw(c.getContext("2d"), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }
  function splat(g, w, h, n, size, color = "60,40,24") {
    for (let i = 0; i < n; i++) {
      const x = r() * w, y = h - r() ** 2 * h, s = r() ** 3 * size + 1;
      g.fillStyle = `rgba(${color},${0.35 + r() * 0.6})`;
      g.beginPath();
      g.ellipse(x, y, s, s * (0.5 + r()), r() * 6, 0, 7);
      g.fill();
    }
  }
  function marker(g, text, x, y, px, color = "#16120f") {
    g.save();
    g.translate(x, y);
    g.rotate((r() - 0.5) * 0.05);
    g.font = `${px}px "Marker Felt", "Chalkboard SE", "Comic Sans MS", cursive`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = color;
    g.fillText(text, 0, 0);
    g.restore();
  }
  const bump = noiseTexture({ size: 256, scale: 32, octaves: 3, seed: 5, contrast: 1.5 });
  const crumple = noiseTexture({ size: 256, scale: 7, octaves: 4, seed: 9, contrast: 2 });

  // ---------- materials ----------
  const wood = material({ color: 0x4a3626, roughness: 0.62, clearcoat: 0.35, clearcoatRoughness: 0.3, bumpMap: bump, bumpScale: 3, dirt: { amount: 0.55, height: 1.4, scale: 0.8 } });
  const cardboard = material({ color: 0x9a7246, roughness: 0.85, bumpMap: bump, bumpScale: 1 });
  const gaffer = material({ color: 0x34363a, roughness: 0.38, clearcoat: 0.4, clearcoatRoughness: 0.35, bumpMap: bump, bumpScale: 2.5 });
  const zip = material({ color: 0xe8e6df, roughness: 0.2, clearcoat: 1 });
  const foil = material({
    color: 0xdfe3e8, metalness: 1, roughness: 0.24, bumpMap: crumple, bumpScale: 5, envMap: scene.environment, envMapIntensity: 1.7,
    map: canvasTex(128, 512, (g, w, h) => {
      g.fillStyle = "#fff";
      g.fillRect(0, 0, w, h);
      splat(g, w, h, 90, 8, "90,62,38");
    }),
  });
  foil.map.repeat.set(3, 0.5);

  // ---------- gate, fence, posts ----------
  {
    const parts = [];
    for (const s of [-1, 1]) {
      parts.push(at(cyl(0.2, 0.26, 4.6), s * 3.3, 2.1, -6.5, 0, 0, s * 0.015));
      parts.push(at(cyl(0.1, 0.13, 1.7, 8), s * 2.95, 0.6, -6.3, 0, 0, s * 0.45));
      parts.push(at(cyl(0.09, 0.11, 3.6, 8), s * 6.4, 1.6, -4.2, 0, 0, -s * 0.02)); // banner poles
      parts.push(at(cyl(0.05, 0.05, 1.5, 8), s * 5.75, 3.25, -4.2, 0, 0, PI / 2));
    }
    parts.push(at(box(8.4, 0.3, 0.36, 0.08), 0, 4.05, -6.5, 0, 0, 0.012));
    parts.push(at(box(7.2, 0.2, 0.26, 0.06), 0, 3.35, -6.5, 0, 0, -0.01));
    for (let x = -14; x <= 14; x += 0.42) {
      if (abs(x) < 3.2) continue;
      const h = 1.5 + r() * 0.5;
      parts.push(at(box(0.34, h, 0.07), x, h / 2 - 0.15, -9 + r() * 0.1, 0, 0, (r() - 0.5) * 0.07));
    }
    for (const s of [-1, 1]) parts.push(at(box(11, 0.14, 0.1), s * 8.7, 1.05, -8.9));
    merged(parts, wood);
    const ties = [];
    for (const s of [-1, 1]) for (const y of [3.35, 4.05]) for (const d of [-0.05, 0.05]) ties.push(at(new THREE.TorusGeometry(0.235, 0.022, 6, 20), s * 3.3, y - 0.22 + d, -6.5, PI / 2));
    merged(ties, gaffer, scene, false);
  }

  // hand-lettered cardboard sign hanging off the gate
  {
    const tex = canvasTex(512, 220, (g, w, h) => {
      g.fillStyle = "#8d6a42";
      g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 9) (g.fillStyle = "rgba(0,0,0,.07)"), g.fillRect(x, 0, 3, h);
      marker(g, "BLADE CATCH DOJO", w / 2, 78, 50);
      marker(g, "(cardboard swords ONLY)", w / 2, 152, 34, "#4a0c07");
      g.fillStyle = "#2b2c2f";
      for (const x of [20, w - 110]) g.fillRect(x, -6, 90, 34);
      splat(g, w, h, 160, 9);
    });
    const sign = new THREE.Mesh(box(2.1, 0.9, 0.05), material({ map: tex, roughness: 0.85, color: 0xffffff }));
    sign.position.set(0, 3.68, -6.25);
    sign.rotation.z = -0.025;
    scene.add(sign);
  }

  // ---------- team banners (torn cloth, waving in the vertex shader) ----------
  const wind = { value: 0 };
  const cloth = canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = "#d8d2c6";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < w; i += 4) (g.fillStyle = `rgba(0,0,0,${r() * 0.1})`), g.fillRect(i, 0, 2, h);
    g.strokeStyle = "#221a16";
    g.lineWidth = 16;
    g.beginPath();
    g.arc(w / 2, 170, 62, 0.4, 6.2);
    g.stroke();
    marker(g, "CATCH!", w / 2, 320, 54);
    splat(g, w, h, 240, 11);
    g.globalCompositeOperation = "destination-out";
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w; x += 16) g.lineTo(x, h - 15 - r() * r() * 130);
    g.lineTo(w, h);
    g.fill();
    for (let i = 0; i < 5; i++) g.beginPath(), g.ellipse(r() * w, h * (0.45 + r() * 0.45), 3 + r() * 6, 10 + r() * 24, r(), 0, 7), g.fill();
  });
  const banners = [-1, 1].map((s) => {
    const m = new THREE.MeshPhysicalMaterial({ map: cloth, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.75, sheen: 0.5, emissive: 0x000000, emissiveMap: cloth });
    const gust = { value: 1 };
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uT = wind;
      sh.uniforms.uGust = gust;
      sh.vertexShader = "uniform float uT; uniform float uGust;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        float k = (1.0 - uv.y) * uGust;
        transformed.z += sin(uT * 2.3 + position.y * 3.0 + position.x * 2.0) * 0.16 * k;
        transformed.x += sin(uT * 1.4 + position.y * 2.0) * 0.07 * k;`);
    };
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 2.4, 10, 24), m);
    mesh.position.set(s * 5.65, 2.02, -4.15);
    scene.add(mesh);
    return { m, gust, mesh };
  });

  // ---------- bamboo ----------
  {
    const stalks = [];
    for (const s of [-1, 1]) for (let i = 0; i < 22; i++) stalks.push({ x: s * (5 + r() * 6), z: -5.5 - r() * 7, h: 4 + r() * 4, lean: (r() - 0.5) * 0.18, rad: 0.05 + r() * 0.05 });
    const SEG = 9;
    const stemGeo = mergeGeometries([cyl(0.94, 1, 0.97, 9).translate(0, 0.5, 0), new THREE.TorusGeometry(1, 0.16, 4, 9).rotateX(PI / 2)]);
    const stems = new THREE.InstancedMesh(stemGeo, material({ color: 0x57692f, roughness: 0.3, clearcoat: 0.6, sss: { color: 0x6c8a20, strength: 0.12 } }), stalks.length * SEG);
    const leafShape = new THREE.Shape().moveTo(0, 0).quadraticCurveTo(0.09, 0.16, 0, 0.55).quadraticCurveTo(-0.09, 0.16, 0, 0);
    const leaves = new THREE.InstancedMesh(new THREE.ShapeGeometry(leafShape, 5), material({ color: 0x4f6b2a, side: THREE.DoubleSide, roughness: 0.4, sss: { color: 0x87a82c, strength: 0.25 } }), stalks.length * 40);
    let n = 0, l = 0;
    for (const st of stalks) {
      for (let k = 0; k < SEG; k++) {
        const len = st.h / SEG;
        dummy.position.set(st.x - sin(st.lean) * len * k, len * k - 0.1, st.z);
        dummy.rotation.set(0, 0, st.lean);
        dummy.scale.set(st.rad, len, st.rad);
        dummy.updateMatrix();
        stems.setMatrixAt(n++, dummy.matrix);
      }
      for (let k = 0; k < 40; k++) {
        const y = st.h * (0.35 + r() * 0.65);
        dummy.position.set(st.x - sin(st.lean) * y + (r() - 0.5) * 0.9, y, st.z + (r() - 0.5) * 0.9);
        dummy.rotation.set((r() - 0.5) * 2, r() * 6, PI + (r() - 0.5) * 2.2);
        dummy.scale.setScalar(0.6 + r() * 0.8);
        dummy.updateMatrix();
        leaves.setMatrixAt(l++, dummy.matrix);
      }
    }
    scene.add(stems, leaves);
  }

  // ---------- hazy pines far back ----------
  {
    // stacked, ragged cones merged into one tree, then instanced
    const tiers = [];
    for (let i = 0; i < 9; i++) {
      const g = new THREE.ConeGeometry(1.25 - i * 0.12, 1, 16, 1, true);
      const p = g.attributes.position;
      for (let v = 0; v < p.count; v++) {
        if (p.getY(v) > 0.4) continue;
        const jag = v % 2 ? 0.62 + r() * 0.2 : 1 + r() * 0.3;
        p.setXYZ(v, p.getX(v) * jag, p.getY(v) - (jag - 0.8) * 0.3, p.getZ(v) * jag);
      }
      g.computeVertexNormals();
      tiers.push(g.translate(0, 0.9 + i * 0.5, 0));
    }
    tiers.push(cyl(0.12, 0.2, 1.4, 7).translate(0, 0.6, 0));
    const pines = new THREE.InstancedMesh(mergeGeometries(tiers), material({ color: 0x0f1d14, roughness: 1, side: THREE.DoubleSide }), 80);
    for (let i = 0; i < 80; i++) {
      const s = 0.65 + r() * 0.6;
      dummy.position.set((i / 80 - 0.5) * 58 + (r() - 0.5) * 2, -0.3, -13 - r() * 13);
      dummy.rotation.set(0, r() * 6, (r() - 0.5) * 0.08);
      dummy.scale.set(s, s * (0.8 + r() * 0.5), s);
      dummy.updateMatrix();
      pines.setMatrixAt(i, dummy.matrix);
    }
    scene.add(pines);
  }

  // ---------- the sword: cardboard, foil, gaffer tape and a phone for a grip ----------
  const sword = new THREE.Group();
  const tails = new THREE.Group(); // loose tape ends that always hang down
  const teamTape = material({ color: 0x3b82f6, roughness: 0.35, clearcoat: 0.6, bumpMap: bump, bumpScale: 2.5 });
  {
    // blade along +Y from the guard at y = 0.3; slight curve toward -x
    const blade = (from, to, half, depth) => {
      const curve = (t) => -0.22 * t * t;
      const s = new THREE.Shape();
      const N = 18, pt = (t, side) => [curve(t) + side * half * (t > 0.86 ? 1 - ((t - 0.86) / 0.14) * 0.92 : 1), 0.3 + t * 1.75];
      for (let i = 0; i <= N; i++) s[i ? "lineTo" : "moveTo"](...pt(from + ((to - from) * i) / N, -1));
      for (let i = N; i >= 0; i--) s.lineTo(...pt(from + ((to - from) * i) / N, 1));
      return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2 }).translate(0, 0, -depth / 2);
    };
    merged([blade(0, 1, 0.165, 0.04), at(cyl(0.27, 0.27, 0.08, 8), 0, 0.27, 0), at(box(0.1, 0.62, 0.05), 0, -0.05, -0.08)], cardboard, sword); // blade core, guard, spine
    merged([blade(0, 0.88, 0.148, 0.062)], foil, sword, false);
    const tape = [];
    for (const [y, w, a] of [[0.55, 0.37, 0.12], [1.55, 0.36, -0.18], [1.62, 0.36, 0.1]]) tape.push(at(box(w, 0.09, 0.082), -0.22 * ((y - 0.3) / 1.75) ** 2, y, 0, 0, 0, a));
    tape.push(at(cyl(0.3, 0.3, 0.035, 8), 0, 0.27, 0)); // guard rim
    merged(tape, gaffer, sword, false);
    // the phone grip
    merged([at(box(0.26, 0.56, 0.085, 0.04), 0, -0.04, 0)], material({ color: 0x14161b, roughness: 0.12, clearcoat: 1, metalness: 0.4 }), sword);
    const screen = canvasTex(128, 256, (g, w, h) => {
      g.fillStyle = "#04070d";
      g.fillRect(0, 0, w, h);
      marker(g, "SWING", w / 2, 100, 34, "#d9f4ff");
      marker(g, "ME", w / 2, 145, 34, "#d9f4ff");
    });
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.21, 0.42), new THREE.MeshPhysicalMaterial({ color: 0x222222, emissive: 0xffffff, emissiveMap: screen, emissiveIntensity: 0.7, roughness: 0.05, clearcoat: 1 }));
    glass.position.set(0, -0.04, 0.045);
    sword.add(glass);
    const team = [at(box(0.3, 0.11, 0.115), 0, 0.17, 0, 0, 0, 0.08), at(box(0.3, 0.13, 0.115), 0, -0.27, 0, 0, 0, -0.1), at(cyl(0.09, 0.09, 0.09, 10), 0, -0.36, 0)];
    merged(team, teamTape, sword, false);
    merged([[-0.06, -0.22], [0.07, 0.3]].map(([x, a]) => at(box(0.075, 0.42, 0.012).translate(0, -0.21, 0), x, 0, x * 0.2, 0, 0, a)), teamTape, tails, false);
    tails.position.set(0, -0.38, 0.03);
    sword.add(tails);
    const ties = [];
    for (const y of [-0.17, 0.09]) {
      ties.push(at(new THREE.TorusGeometry(0.15, 0.011, 5, 24).scale(1, 0.4, 1), 0, y, 0, PI / 2));
      ties.push(at(box(0.16, 0.018, 0.008, 0.003), 0.21, y + 0.03, 0.03, 0, 0, 0.4));
    }
    merged(ties, zip, sword, false);
    // masking-tape label with marker writing, running up the blade
    const label = canvasTex(512, 96, (g, w, h) => {
      g.fillStyle = "#cdbb8c";
      g.fillRect(0, 0, w, h);
      marker(g, "VERY SHARP (it's foil)", w / 2, h / 2, 42);
      splat(g, w, h, 40, 5);
    });
    const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.15), material({ map: label, roughness: 0.8 }));
    strip.position.set(-0.04, 1.05, 0.043);
    strip.rotation.z = PI / 2 + 0.09;
    sword.add(strip);
    const mud = [];
    for (let i = 0; i < 26; i++) {
      const t = 0.62 + r() * 0.38, s = 0.012 + r() ** 3 * 0.05;
      mud.push(lump(s, { detail: 6, seed: i + 1, bumpiness: 0.3, squash: [1, 1.6, 0.6] }).translate(-0.22 * t * t + (r() - 0.5) * 0.18, 0.3 + t * 1.75, (r() < 0.5 ? -1 : 1) * 0.038));
    }
    merged(mud, material({ color: 0x3c2817, roughness: 0.25, clearcoat: 1 }), sword, false);
  }
  scene.add(sword);

  // ---------- soft clay hands: a smooth union of capsules, meshed once with surface nets ----------
  function handGeometry() {
    const bones = []; // [ax, ay, az, bx, by, bz, ra, rb]
    const bone = (a, b, ra, rb) => bones.push([...a, ...b, ra, rb]);
    [[0.18, 0.4, 0.078], [0.06, 0.47, 0.082], [-0.065, 0.44, 0.079], [-0.18, 0.34, 0.069]].forEach(([z, len, rad]) => {
      const k = [0, 0.02, z], m = [-0.015, len * 0.55, z * 1.14], t = [-0.085, len * 0.97, z * 1.22];
      bone([0.01, -0.34, z * 0.45], k, 0.11, rad * 1.15);
      bone(k, m, rad, rad * 0.9);
      bone(m, t, rad * 0.93, rad * 0.78);
    });
    bone([0, -0.3, 0.1], [-0.05, -0.08, 0.33], 0.13, 0.1);
    bone([-0.05, -0.08, 0.33], [-0.1, 0.17, 0.39], 0.098, 0.075);
    bone([0, -0.32, 0], [0.02, -0.82, 0], 0.17, 0.19);
    const sdf = (x, y, z) => {
      x *= 1.3; // flatten
      let d = 9;
      for (const [ax, ay, az, bx, by, bz, ra, rb] of bones) {
        const X = bx * 1.3 - ax * 1.3, Y = by - ay, Z = bz - az, px = x - ax * 1.3, py = y - ay, pz = z - az;
        const t = max(0, min(1, (px * X + py * Y + pz * Z) / (X * X + Y * Y + Z * Z)));
        const e = Math.hypot(px - X * t, py - Y * t, pz - Z * t) - (ra + (rb - ra) * t);
        const h = max(0.045 - abs(d - e), 0) / 0.045;
        d = min(d, e) - h * h * 0.01125;
      }
      return d / 1.15;
    };
    const step = 0.024, lo = [-0.3, -0.9, -0.36], n = [25, 67, 41];
    const id = (i, j, k) => i + n[0] * (j + n[1] * k);
    const val = new Float32Array(n[0] * n[1] * n[2]), vert = new Int32Array(val.length).fill(-1);
    for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) val[id(i, j, k)] = sdf(lo[0] + i * step, lo[1] + j * step, lo[2] + k * step);
    const pos = [], nor = [], col = [], index = [], g = V();
    const grain = rng(3), e = 0.004, mudColor = [0.2, 0.12, 0.07];
    for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
      let sx = 0, sy = 0, sz = 0, c = 0;
      for (let axis = 0; axis < 3; axis++) for (let q = 0; q < 4; q++) {
        const a = [i, j, k], u = (axis + 1) % 3, w = (axis + 2) % 3;
        a[u] += q & 1;
        a[w] += q >> 1;
        const va = val[id(...a)];
        a[axis]++;
        const vb = val[id(...a)];
        if (va < 0 === vb < 0) continue;
        a[axis] -= 1 - va / (va - vb);
        sx += a[0]; sy += a[1]; sz += a[2]; c++;
      }
      if (!c) continue;
      const x = lo[0] + (sx / c) * step, y = lo[1] + (sy / c) * step, z = lo[2] + (sz / c) * step;
      vert[id(i, j, k)] = pos.length / 3;
      pos.push(x, y, z);
      g.set(sdf(x + e, y, z) - sdf(x - e, y, z), sdf(x, y + e, z) - sdf(x, y - e, z), sdf(x, y, z + e) - sdf(x, y, z - e)).normalize();
      nor.push(g.x, g.y, g.z);
      // caked mud, baked into the surface so it moves with the hand
      const patch = sin(x * 23 + sin(z * 17) * 2) + sin(y * 19 + sin(x * 13) * 2) + sin(z * 27 + y * 11) + (y > 0.25 ? 0.5 : 0) + (y < -0.45 ? 0.6 : 0);
      const dirt = max(0, min(1, (patch - 1.5 + (grain() - 0.5) * 0.9) * 1.8));
      const shade = 0.94 + grain() * 0.06;
      for (let a = 0; a < 3; a++) col.push(shade + (mudColor[a] - shade) * dirt);
    }
    for (let axis = 0; axis < 3; axis++) {
      const u = (axis + 1) % 3, w = (axis + 2) % 3;
      for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
        const a = [i, j, k], va = val[id(...a)];
        a[axis]++;
        const vb = val[id(...a)];
        if (va < 0 === vb < 0) continue;
        a[axis]--;
        const q = [[1, 1], [0, 1], [0, 0], [1, 0]].map(([du, dw]) => {
          const b = a.slice();
          b[u] -= du;
          b[w] -= dw;
          return vert[id(...b)];
        });
        if (va < 0) index.push(q[0], q[1], q[2], q[0], q[2], q[3]);
        else index.push(q[0], q[2], q[1], q[0], q[3], q[2]);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(index);
    return geo;
  }

  const clay = material({ color: 0xffffff, vertexColors: true, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.22, bumpMap: bump, bumpScale: 0.8, sss: { color: 0xff7040, strength: 0.25 } });
  // grab the kit's subsurface uniform so it can follow the team colour
  const clayUniforms = {};
  const compile = clay.onBeforeCompile;
  clay.onBeforeCompile = (sh) => (compile(sh), Object.assign(clayUniforms, sh.uniforms));
  const cuffTape = teamTape.clone();

  const hands = new THREE.Group(); // origin between the palms; +y is where the fingers point
  hands.scale.setScalar(1.2);
  const geo = handGeometry();
  const pair = [1, -1].map((s) => {
    const h = new THREE.Group();
    const mesh = new THREE.Mesh(geo, clay);
    mesh.castShadow = mesh.receiveShadow = true;
    h.add(mesh);
    merged([at(cyl(0.2, 0.22, 0.3, 18).scale(0.85, 1, 1), 0.012, -0.66, 0)], cardboard, h, false);
    merged([at(cyl(0.213, 0.217, 0.11, 18).scale(0.85, 1, 1), 0.012, -0.6, 0)], cuffTape, h, false);
    merged([at(new THREE.TorusGeometry(0.22, 0.012, 5, 24).scale(0.85, 1, 1), 0.012, -0.74, 0, PI / 2), at(box(0.018, 0.17, 0.012, 0.003), 0.05, -0.68, 0.23, 0, 0, -0.5)], zip, h, false);
    h.scale.x = s; // palm faces -x, mirrored for the other hand
    hands.add(h);
    return h;
  });
  scene.add(hands);
  // the hackathon rig: a forked broom handle stuck in the mud
  const rig = new THREE.Group();
  merged([cyl(0.05, 0.06, 1, 10).translate(0, 0.5, 0)], wood, rig, false);
  scene.add(rig);
  const yoke = merged([at(cyl(0.045, 0.045, 0.85, 10), 0, 0, 0, 0, 0, PI / 2), at(box(0.2, 0.14, 0.14), 0, 0, 0)], gaffer, scene, false);

  // ---------- effects ----------
  const burst = (count, geoB, mat) => {
    const mesh = new THREE.InstancedMesh(geoB, mat, count);
    mesh.frustumCulled = false;
    mesh.visible = false;
    scene.add(mesh);
    const v = Array.from({ length: count }, () => {
      const a = r() * PI * 2, up = r(), sp = 0.3 + r() * 0.7;
      return { v: V(cos(a) * sp, up, sin(a) * sp * 0.6), s: 0.4 + r() ** 2 };
    });
    return { mesh, v };
  };
  const sparks = burst(110, new THREE.BoxGeometry(0.014, 0.16, 0.014), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 5.5, 1.6), fog: false }));
  const clods = burst(150, lump(0.05, { detail: 6, bumpiness: 0.4, seed: 4 }), material({ color: 0x35230f, roughness: 0.2, clearcoat: 1 }));
  const drops = burst(130, new THREE.SphereGeometry(0.022, 6, 4), material({ color: 0x9a8672, roughness: 0.05, clearcoat: 1 }));
  const confetti = burst(120, new THREE.PlaneGeometry(0.09, 0.14), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.4, emissive: 0x222222 }));
  const UP = V(0, 1, 0), tmp = V();
  function fly({ mesh, v }, age, origin, speed, up, gravity, life, streak) {
    mesh.visible = age >= 0 && age < life;
    if (!mesh.visible) return;
    for (let i = 0; i < v.length; i++) {
      const p = v[i];
      tmp.set(p.v.x * speed, p.v.y * up, p.v.z * speed);
      dummy.position.copy(origin).addScaledVector(tmp, age);
      dummy.position.y -= 0.5 * gravity * age * age;
      const landed = dummy.position.y < 0;
      if (landed) dummy.position.y = 0.01;
      tmp.y -= gravity * age;
      if (streak) dummy.quaternion.setFromUnitVectors(UP, tmp.normalize());
      else dummy.rotation.set(i + age * 4, i * 2.3, i);
      const s = p.s * max(0, 1 - (age / life) ** 3);
      dummy.scale.set(s, streak && landed ? 0 : s, s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  // slash trail: a crescent that fades toward its tail
  const slashMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uFade: { value: 0 }, uColor: { value: new THREE.Color() } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `varying vec2 vUv; uniform float uFade; uniform vec3 uColor;
      void main(){ float a = pow(vUv.x, 2.0) * smoothstep(0.0, 0.7, vUv.y) * smoothstep(1.0, 0.85, vUv.y) * uFade;
        gl_FragColor = vec4(mix(uColor, vec3(1.0), vUv.y * vUv.y) * 1.8, a); }`,
  });
  const arc = new THREE.RingGeometry(0.7, 1, 48, 1, 0, PI * 0.85);
  {
    // uv.x = along the arc (0 tail .. 1 head), uv.y = inner .. outer
    const p = arc.attributes.position, uv = arc.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, 1 - Math.atan2(p.getY(i), p.getX(i)) / (PI * 0.85), (Math.hypot(p.getX(i), p.getY(i)) - 0.7) / 0.3);
  }
  const slash = new THREE.Mesh(arc, slashMat);
  slash.visible = false;
  scene.add(slash);

  const flash = new THREE.PointLight(0xffb45a, 0, 7, 1.8);
  const glow = new THREE.PointLight(0xffffff, 0, 8, 1.4);
  scene.add(flash, glow);

  // drizzle, animated on the GPU
  {
    const N = 1100, p = new Float32Array(N * 6), end = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      const x = (r() - 0.5) * 22, y = r() * 6, z = -9 + r() * 15;
      p.set([x, y, z, x, y, z], i * 6);
      end[i * 2 + 1] = 1;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("end", new THREE.BufferAttribute(end, 1));
    const rain = new THREE.LineSegments(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uT: wind },
      vertexShader: `attribute float end; uniform float uT; varying float vA;
        void main(){ vec3 p = position; p.y = mod(p.y - uT * 7.0, 6.0) + end * 0.22; p.x += p.y * 0.07; vA = end;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: "varying float vA; void main(){ gl_FragColor = vec4(0.75, 0.8, 0.86, 0.04 + vA * 0.16); }",
    }));
    rain.frustumCulled = false;
    scene.add(rain);
  }
  // rain rings on the puddles only
  const rings = new THREE.InstancedMesh(new THREE.RingGeometry(0.85, 1, 20).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ color: 0x8b969e, transparent: true, opacity: 0.28, depthWrite: false }), 50);
  const spots = [];
  const water = -0.05 - (0.5 - 0.24) * 0.5;
  for (let i = 0; i < 6000 && spots.length < 50; i++) {
    const x = (r() - 0.5) * 14, z = -5 + r() * 10;
    if (heightAt(x, z) < water - 0.015) spots.push({ x, z, o: r() });
  }
  rings.count = spots.length;
  scene.add(rings);

  // ---------- animation state (nothing allocated per frame) ----------
  const clamp01 = (x) => max(0, min(1, x));
  const ease = (x) => ((x = clamp01(x)), x * x * (3 - 2 * x));
  const mix = THREE.MathUtils.lerp;
  let target = -1, side = -1; // which side holds the sword: -1 left, 1 right
  let tense = 0, win = 0, winSide = 1, strike = 0, strikeHit = true, lastAge = 9, swordSideAtShot = -1;
  const swordColor = new THREE.Color("#3b82f6"), handColor = new THREE.Color("#f59e0b"), c = new THREE.Color();
  const white = new THREE.Color(1, 1, 1), peach = new THREE.Color(0xe8a98a);
  const impact = V(), origin = V();

  let first = true;
  function update(dt, state, time) {
    wind.value = time;
    const k = first ? 1 : 1 - Math.exp(-dt * 7);
    if (state.attacker) target = state.attacker === 2 ? 1 : -1;
    side += (target - side) * (first ? 1 : 1 - Math.exp(-dt * 4.5));
    first = false;
    if (abs(target - side) < 0.002) side = target;

    const shot = state.shot[0] ?? state.shot[1];
    if (shot) {
      strikeHit = shot.hit;
      lastAge = shot.age;
      swordSideAtShot = target;
    }
    strike += ((shot ? 1 : 0) - strike) * (shot ? 1 : k);
    const age = shot ? shot.age : 9;
    const playing = state.phase === "countdown" || state.phase === "round";
    tense += ((playing && !shot ? 1 : 0) - tense) * k;
    const won = (state.phase === "result" || state.phase === "match") && state.winnerSide > 0;
    if (won) winSide = state.winnerSide === 1 ? -1 : 1;
    win += ((won ? 1 : 0) - win) * k;

    // X keeps the props at the same screen fraction from 16:10 to 21:9
    const X = 1.2 * camera.aspect;
    const dir = shot ? -swordSideAtShot : -side; // from the sword toward the hands
    const across = 1 - side * side; // 0 at either end, 1 mid-swap
    const winSword = win * clamp01(side * winSide), winHands = win * clamp01(-side * winSide);

    // sword: planted -> raised -> swung
    let x = side * X, y = 1.68 + heightAt(side * X, 1.2), z = 1.2 - across * 2.6, a = PI + side * 0.3;
    const up = max(tense, winSword);
    x = mix(x, side * (X + 0.15), up);
    y = mix(y, 1.2 + winSword * 0.25 + sin(time * 2.2) * 0.04, up) + across * 0.6;
    a = mix(a, -side * (0.5 - winSword * 0.42) + sin(time * 17) * 0.012 * tense, up);
    if (strike > 0.001) {
      const p = shot ? ease(age / 0.09) : 1;
      const sx = mix(-dir * X, dir * (X - (strikeHit ? 1.45 : 1.6)), p);
      const sy = strikeHit ? 1.3 : mix(1.3, 1.05, p);
      // overhead swing, passing through upright
      const sa = mix(dir * 0.5, -dir * (strikeHit ? 1.62 : 2.22), p);
      x = mix(x, sx, strike);
      y = mix(y, sy + (strikeHit ? sin(age * 45) * 0.03 * Math.exp(-age * 6) : 0), strike);
      z = mix(z, strikeHit ? 1.25 : 2, strike);
      // blend through upright, not the long way round from the planted pose
      if (a > PI / 2) a -= 2 * PI;
      if (a < -PI) a += 2 * PI;
      a = mix(a, sa, strike);
    }
    sword.position.set(x, y, z);
    sword.rotation.set(0, sin(time * 0.7) * 0.12 * (1 - strike), a);
    sword.scale.setScalar(1.22);
    tails.rotation.z = -a + sin(time * 2.6) * 0.09;

    // hands: resting -> tense -> clamped or knocked apart
    const landed = strike * (shot ? ease(age / 0.08) : 1); // hands react as the blade arrives
    const hx = -side * X, clampK = strikeHit ? landed : 0, miss = strikeHit ? 0 : landed;
    const lift = tense * 0.2 + winHands * 0.45;
    hands.position.set(hx + miss * dir * 0.8, mix(1.08 + lift + sin(time * 1.7) * 0.02 + across * 0.9 - miss * 0.2, 1.3 + 0.13 * dir, clampK), 1.2 + across * 1.3);
    const toBlade = -side * PI / 2; // fingers point at the attacker while catching
    hands.rotation.set(0, side * 0.35 * (1 - clampK), mix(side * 0.06, toBlade, clampK) - miss * dir * 0.55);
    const gap = mix(mix(0.2, 0.36 + sin(time * 19) * 0.006, tense), 0.34, winHands) + miss * 0.25;
    const open = mix(gap, 0.23, clampK);
    pair[0].position.x = open;
    pair[1].position.x = -open;
    const splay = (tense * 0.16 + winHands * 0.45 + miss * 0.5) * (1 - clampK);
    pair[0].rotation.z = -splay;
    pair[1].rotation.z = splay;
    // the stick and crossbar carry the wrists
    const base = heightAt(hands.position.x, 1.2) - 0.15;
    const wrist = hands.position.y - 0.84;
    rig.position.set(hands.position.x, base, hands.position.z - 0.05);
    rig.scale.y = max(0.1, wrist - base);
    rig.visible = yoke.visible = clampK < 0.5 && across < 0.3;
    yoke.position.set(hands.position.x, wrist, hands.position.z - 0.05);
    yoke.scale.x = 0.4 + open * 2.4;

    // team colours follow whoever holds what
    const swordTeam = side < 0 ? 0 : 1;
    swordColor.lerp(c.set(state.colors[swordTeam]), k);
    handColor.lerp(c.set(state.colors[1 - swordTeam]), k);
    teamTape.color.copy(swordColor);
    cuffTape.color.copy(handColor);
    clay.color.copy(white).lerp(handColor, 0.92).multiplyScalar(0.8);
    clayUniforms.uSssColor?.value.copy(handColor).lerp(peach, 0.1);

    banners.forEach((b, i) => {
      const w = win * ((i ? 1 : -1) === winSide ? 1 : 0);
      b.mesh.position.x = (i ? 1 : -1) * min(5.65, 3.05 * camera.aspect);
      b.m.color.set(state.colors[i]).multiplyScalar(0.7 + w * 0.5);
      b.m.emissive.set(state.colors[i]).multiplyScalar(w * 0.45);
      b.gust.value = 1 + w * 1.6;
    });

    // impact effects, all a pure function of the shot's age
    impact.set(dir * (strikeHit ? X - 0.1 : X - 0.2), strikeHit ? 1.3 : 0.12, strikeHit ? 1.3 : 1.6);
    const t = shot ? age : -1;
    fly(sparks, strikeHit ? t : -1, impact, 4.6, 4.4, 9, 0.75, true);
    origin.set(impact.x, strikeHit ? 0.1 : 0.05, impact.z);
    fly(clods, t, origin, strikeHit ? 1.7 : 2.6, strikeHit ? 3.6 : 4.8, 10, 1.5, false);
    fly(drops, t, origin, 2.4, strikeHit ? 3 : 5.6, 10, 1.1, false);
    slash.visible = !!shot && age < 0.7;
    if (slash.visible) {
      slashMat.uniforms.uFade.value = Math.exp(-age * (strikeHit ? 9 : 4));
      slashMat.uniforms.uColor.value.copy(swordColor);
      slash.position.set(dir * (X - 1.5), 1.1, strikeHit ? 1.1 : 1.5);
      slash.scale.set(dir * (strikeHit ? 1.8 : 2.1), strikeHit ? 1.7 : 2, 1);
      slash.rotation.z = -dir * (strikeHit ? 0.05 : 0.5);
    }
    flash.position.set(impact.x, impact.y + 0.2, impact.z + 0.5);
    flash.intensity = shot && strikeHit ? 14 * Math.exp(-lastAge * 7) : 0;

    glow.position.set(winSide * (X + 0.2), 2.6, 2.2);
    glow.color.set(state.colors[winSide < 0 ? 0 : 1]);
    glow.intensity = win * 16;
    confetti.mesh.visible = won;
    if (won) {
      confetti.mesh.material.color.set(state.colors[winSide < 0 ? 0 : 1]);
      for (let i = 0; i < confetti.v.length; i++) {
        const p = confetti.v[i];
        dummy.position.set(winSide * X + p.v.x * 1.5 + sin(time * 2 + i) * 0.12, 4 - ((time * (0.5 + p.s * 0.5) + p.v.y * 4) % 4), 1 + p.v.z * 2);
        dummy.rotation.set(time * 3 + i, i, time * 2 + i * 0.7);
        dummy.scale.setScalar(win);
        dummy.updateMatrix();
        confetti.mesh.setMatrixAt(i, dummy.matrix);
      }
      confetti.mesh.instanceMatrix.needsUpdate = true;
    }

    for (let i = 0; i < spots.length; i++) {
      const p = (time * 1.3 + spots[i].o) % 1;
      dummy.position.set(spots[i].x, water + 0.004, spots[i].z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(0.02 + p * 0.16 * (1 - p * 0.3));
      dummy.updateMatrix();
      rings.setMatrixAt(i, dummy.matrix);
    }
    rings.instanceMatrix.needsUpdate = true;
  }

  return { scene, camera, update };
}
