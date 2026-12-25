// Zen: a misty mud garden with still water. Each side has a stack of wet pebbles with a lotus on top;
// stillness keeps it balanced, shaking knocks it out of line. Contract: see stage.js.
import { Reflector } from "three/addons/objects/Reflector.js";

const FOV = 30;
const CAM = [0, 3.3, 9.6];
const HERO_Z = 0.6;
const HERO_AT = 0.66; // hero position as a fraction of the half screen width

export default function create(kit, renderer) {
  const { THREE, rng, lump } = kit;
  const scene = kit.overcastScene(renderer, { fog: 0.029, sun: 2.3 });
  const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.1, 500);
  camera.position.set(...CAM);
  camera.lookAt(0, 1.35, 0);
  camera.layers.enable(1); // layer 1: small detail that the water does not need to reflect
  const rand = rng(41);
  const dummy = new THREE.Object3D();
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  const add = (parent, geo, mat, { pos, rot, scale, cast = true } = {}) => {
    const m = new THREE.Mesh(geo, mat);
    if (pos) m.position.set(...pos);
    if (rot) m.rotation.set(...rot);
    if (scale) m.scale.set(...scale);
    m.castShadow = cast;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const instances = (geo, mat, count, place, { layer = 0, cast = true } = {}) => {
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    for (let i = 0; i < count; i++) {
      dummy.position.set(0, 0, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      place(dummy, i, mesh);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    mesh.layers.set(layer);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };

  // ---------- terrain: a pond with mud and moss banks ----------
  const smooth = THREE.MathUtils.smoothstep;
  const bumps = (x, z) => Math.sin(x * 1.3 + z * 0.7) * 0.5 + Math.sin(x * 0.6 - z * 1.9 + 2) * 0.3 + Math.sin(x * 3.7 + z * 2.9) * 0.12 + Math.sin(x * 7.1 - z * 5.3) * 0.05;
  const heightAt = (x, z) => {
    const back = smooth(-z + bumps(x, z) * 1.2, 4.2, 9);
    const side = smooth(Math.abs(x) + bumps(z, x) * 0.8 + z * 0.25, 5.2, 8);
    const front = smooth(z + Math.abs(x) * 0.22 + bumps(x, z) * 0.5, 3.2, 5.0);
    const bank = Math.max(back, side, front);
    return -0.35 + bank * (0.62 + back * 0.55) + bumps(x * 1.7, z * 1.7) * 0.1 * (0.3 + bank);
  };
  const mud = kit.mudGround({ clods: 1 }).children[0].material;
  mud.roughness = 0.75;
  const land = new THREE.PlaneGeometry(36, 30, 190, 150).rotateX(-Math.PI / 2).translate(0, 0, -7);
  {
    const p = land.attributes.position, colors = new Float32Array(p.count * 3);
    const soil = new THREE.Color(0x2e1f13), moss = new THREE.Color(0x31461a), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), h = heightAt(x, z);
      p.setY(i, h);
      c.copy(soil).lerp(moss, smooth(bumps(x * 2.1, z * 2.3) + h * 1.4, 0.1, 0.8)).multiplyScalar(0.7 + smooth(h, -0.1, 0.5) * 0.6);
      colors.set([c.r, c.g, c.b], i * 3);
    }
    land.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    land.computeVertexNormals();
  }
  add(scene, land, mud, { cast: false });

  // ---------- water ----------
  const fogU = THREE.UniformsLib.fog;
  const water = new Reflector(new THREE.PlaneGeometry(36, 30), {
    textureWidth: 640,
    textureHeight: 360,
    multisample: 0,
    shader: {
      name: "ZenWater",
      uniforms: {
        ...THREE.UniformsUtils.clone(fogU),
        color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
        uTime: { value: 0 },
        uHero: { value: new THREE.Vector2(-3, 3) },
        uShake: { value: new THREE.Vector2(0, 0) },
        uHalo: { value: new THREE.Vector2(1, 1) },
        uLeft: { value: new THREE.Color() },
        uRight: { value: new THREE.Color() },
      },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vWorld;
        #include <fog_pars_vertex>
        void main(){
          vUv = textureMatrix * vec4(position, 1.0);
          vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform vec2 uHero, uShake, uHalo; uniform vec3 uLeft, uRight;
        varying vec4 vUv; varying vec3 vWorld;
        #include <fog_pars_fragment>
        vec2 rings(vec2 p, float x, float shake){
          vec2 d = p - vec2(x, ${HERO_Z.toFixed(2)}); float r = length(d) + 1e-4;
          float w = cos(r * 13.0 - uTime * 9.0) + 0.5 * cos(r * 23.0 - uTime * 13.0 + atan(d.y, d.x) * 3.0);
          return d / r * w * exp(-r * 0.85) * shake * shake * 0.22;
        }
        float halo(vec2 p, float x){
          float r = length((p - vec2(x, ${HERO_Z.toFixed(2)})) * vec2(1.0, 1.2));
          return exp(-pow((r - 1.65) * 14.0, 2.0)) + 0.35 * exp(-pow((r - 2.0) * 16.0, 2.0)) + 0.12 * smoothstep(1.9, 1.0, r);
        }
        void main(){
          vec2 p = vWorld.xz;
          vec2 slope = vec2(sin(p.x * 1.7 + p.y * 2.3 + uTime * 0.6), sin(p.x * 2.9 - p.y * 1.3 - uTime * 0.5)) * 0.006;
          slope += rings(p, uHero.x, uShake.x) + rings(p, uHero.y, uShake.y);
          vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
          vec3 view = normalize(cameraPosition - vWorld);
          vec3 refl = texture2DProj(tDiffuse, vUv + vec4(slope * 0.22 * vUv.w, 0.0, 0.0)).rgb;
          float f = 0.07 + 0.6 * pow(1.0 - max(dot(view, n), 0.0), 3.0);
          vec3 col = mix(vec3(0.010, 0.016, 0.011), refl * vec3(0.8, 0.9, 0.85), f);
          col *= 1.0 - 0.35 * smoothstep(3.0, 0.0, abs(vWorld.x)) * smoothstep(-5.0, -1.0, vWorld.z);
          float glint = pow(max(dot(reflect(-view, n), normalize(vec3(0.15, 0.3, -1.0))), 0.0), 220.0);
          col += glint * 1.6 * smoothstep(0.02, 0.1, length(slope));
          vec2 q = p + slope * 2.0;
          col += uLeft * halo(q, uHero.x) * uHalo.x * 0.55 + uRight * halo(q, uHero.y) * uHalo.y * 0.55;
          gl_FragColor = vec4(col, 1.0);
          #include <fog_fragment>
        }`,
    },
  });
  water.material.fog = true;
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0, -7);
  const waterU = water.material.uniforms;
  // the ambient occlusion pass draws the scene a second time, and still water changes slowly: reflect every other frame
  let reflect = true, frame = false;
  const mirror = water.onBeforeRender;
  water.onBeforeRender = (...args) => {
    if (!reflect) return;
    reflect = false;
    mirror.apply(water, args);
  };
  scene.add(water);

  // ---------- materials and shared shapes ----------
  /** A lump with mottled speckles baked into vertex colours, so stones do not look like plastic. */
  const speckled = (radius, opts) => {
    const geo = lump(radius, opts), r = rng(opts.seed + 99), p = geo.attributes.position;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / radius, y = p.getY(i) / radius, z = p.getZ(i) / radius;
      const blotch = Math.sin(x * 5 + opts.seed) * Math.sin(y * 9 + z * 4) * Math.sin(z * 6 - x * 3);
      const vein = Math.abs(Math.sin(x * 3 + y * 7 + Math.sin(z * 5) + opts.seed)) < 0.07 ? 0.5 : 0;
      const k = 0.85 + blotch * 0.5 + (r() - 0.5) * 0.35 + vein;
      col.set([k, k, k], i * 3);
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return geo;
  };
  const wet = (color) => kit.material({ color, vertexColors: true, roughness: 0.55, clearcoat: 0.8, clearcoatRoughness: 0.12, envMapIntensity: 0.8, dirt: { amount: 0.12, height: 0.45, scale: 1.1 } });
  const stoneMats = [wet(0x4a4d4c), wet(0x6b6056), wet(0x3d4743), wet(0x8a8278)];
  const tape = kit.material({ color: 0x17181a, roughness: 0.42, clearcoat: 0.3, side: THREE.DoubleSide });
  const leafMat = kit.material({ color: 0x4f7a22, roughness: 0.5, clearcoat: 0.5, side: THREE.DoubleSide, sss: { color: 0x8fbf2a, strength: 0.35 } });

  /** A cupped petal pointing along +z from the origin. Pale at the base, full colour at the tip. */
  const petalGeo = (() => {
    const geo = new THREE.PlaneGeometry(1, 1, 8, 12), p = geo.attributes.position;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) * 2, t = p.getY(i) + 0.5;
      const w = Math.pow(Math.sin(Math.PI * Math.min(0.97, t * 0.86 + 0.05)), 0.8) * 0.3;
      p.setXYZ(i, u * w, u * u * w * 0.55 + t * t * t * 0.22, t);
      const k = smooth(t, 0.05, 0.75), vein = 1 - Math.abs(Math.sin(u * 9)) * 0.12;
      col.set([(1 - k * 0.1) * vein, (1.0 - k * 0.1) * vein, (0.95 - k * 0.05) * vein], i * 3);
      if (k < 1) for (let c = 0; c < 3; c++) col[i * 3 + c] += (1 - k) * 0.7;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    return geo;
  })();

  // ---------- the two hero stacks ----------
  const SIZES = [0.7, 0.54, 0.42, 0.3];
  const FLAT = [0.52, 0.56, 0.6, 0.66];
  const heroes = [0, 1].map((side) => {
    const root = new THREE.Group();
    scene.add(root);
    add(root, speckled(1.15, { detail: 30, bumpiness: 0.22, seed: 11 + side, squash: [1.05, 0.22, 0.9] }), stoneMats[2], { pos: [0, -0.02, 0] });
    const paint = kit.material({ roughness: 0.38, clearcoat: 0.7, clearcoatRoughness: 0.15 });
    let y = 0.2;
    const stones = SIZES.map((s, i) => {
      const geo = speckled(s, { detail: 32, bumpiness: 0.1, seed: 5 + i * 3 + side * 17, squash: [1.08, FLAT[i], 0.95] });
      const mesh = add(root, geo, stoneMats[(i + side * 2 + 1) % 4]);
      const half = s * FLAT[i];
      const home = y + half * 0.93;
      y += half * 1.86;
      if (i < 3) {
        // painted ring in the player's colour: the triangles of a band, lifted a hair off the stone
        const band = geo.clone(), idx = geo.index.array, keep = [], row = geo.parameters.widthSegments + 1;
        for (let t = 0; t < idx.length; t += 3) {
          const rows = [0, 1, 2].map((k) => (idx[t + k] / row) | 0);
          if (Math.min(...rows) >= 15 && Math.max(...rows) <= 18) keep.push(idx[t], idx[t + 1], idx[t + 2]);
        }
        band.setIndex(keep);
        add(mesh, band, paint, { scale: [1.012, 1.012, 1.012], cast: false });
      }
      return { mesh, home, half, phase: rand() * 7, lean: (i % 2 ? 1 : -1) * (side ? -1 : 1) };
    });
    add(stones[0].mesh, new THREE.BoxGeometry(0.17, 0.012, 0.6), tape, { pos: [0.25, 0.33, 0.1], rot: [0.12, 0.6, -0.14] });

    const flower = new THREE.Group();
    root.add(flower);
    const petalMat = kit.material({ vertexColors: true, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3, side: THREE.DoubleSide, sss: { strength: 0.45 } });
    const petals = new THREE.InstancedMesh(petalGeo, petalMat, 23);
    petals.castShadow = petals.receiveShadow = true;
    petals.frustumCulled = false;
    flower.add(petals);
    add(flower, new THREE.CylinderGeometry(0.11, 0.06, 0.1, 20), kit.material({ color: 0xc9b52c, roughness: 0.45, clearcoat: 0.6, sss: { color: 0xffd23a, strength: 0.3 } }), { pos: [0, 0.13, 0] });
    const stamen = new THREE.InstancedMesh(new THREE.SphereGeometry(0.022, 8, 6), kit.material({ color: 0xffcf4a, roughness: 0.4, emissive: 0x5a3a00 }), 26);
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4, r = 0.11 + (i % 3) * 0.022;
      dummy.position.set(Math.cos(a) * r, 0.17 + (i % 4) * 0.012, Math.sin(a) * r);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stamen.setMatrixAt(i, dummy.matrix);
    }
    flower.add(stamen);
    add(flower, new THREE.CylinderGeometry(0.045, 0.06, 0.16, 12), leafMat, { pos: [0, -0.03, 0] });
    // two sprout leaves under the bloom
    for (const s of [-1, 1]) add(flower, petalGeo.clone().deleteAttribute("color"), leafMat, { rot: [-0.15, s * 1.75, 0], scale: [0.55, 0.6, 0.62] });
    // a zip-tied wire sensor on the island
    add(root, new THREE.BoxGeometry(0.24, 0.08, 0.17), kit.material({ color: 0x1f5a34, roughness: 0.35, clearcoat: 0.8 }), { pos: [(side ? -1 : 1) * 0.82, 0.2, 0.45], rot: [0.2, 0.5, 0.15] });
    const wire = new THREE.CatmullRomCurve3([V(0.82, 0.22, 0.45), V(1.05, 0.3, 0.3), V(1.2, 0.02, 0.45), V(1.6, -0.12, 0.2)].map((v) => ((v.x *= side ? -1 : 1), v)));
    add(root, new THREE.TubeGeometry(wire, 30, 0.018, 6), kit.material({ color: side ? 0xb8452c : 0xd1b23a, roughness: 0.35, clearcoat: 0.6 }));

    // floating petals in the player's colour around the island
    const floatMat = kit.material({ roughness: 0.35, clearcoat: 0.6, side: THREE.DoubleSide, sss: { strength: 0.3 } });
    const floating = new THREE.InstancedMesh(petalGeo.clone().deleteAttribute("color"), floatMat, 9);
    for (let i = 0; i < 9; i++) {
      const a = rand() * 6.3, r = 1.25 + rand() * 0.7;
      dummy.position.set(Math.cos(a) * r, 0.012, Math.sin(a) * r * 0.75);
      dummy.rotation.set(0, rand() * 6, 0);
      dummy.scale.setScalar(0.17 + rand() * 0.09);
      dummy.updateMatrix();
      floating.setMatrixAt(i, dummy.matrix);
    }
    floating.frustumCulled = false;
    root.add(floating);

    const top = y + 0.02;
    return { root, stones, flower, petals, petalMat, paint, floatMat, top, hex: "", color: new THREE.Color(), calm: 1, fall: 0, bloom: 0 };
  });

  // ---------- mud flecks thrown up when shaking or toppling ----------
  const FLECKS = 70;
  const fleckGeo = lump(1, { detail: 5, bumpiness: 0.4, seed: 3 });
  const fleckMat = kit.material({ color: 0x3a2716, roughness: 0.35, clearcoat: 0.7 });
  const seeds = Float32Array.from({ length: FLECKS * 4 }, rand);
  for (const h of heroes) {
    h.flecks = new THREE.InstancedMesh(fleckGeo, fleckMat, FLECKS);
    h.flecks.frustumCulled = false;
    h.flecks.layers.set(1);
    h.root.add(h.flecks);
  }

  // ---------- garden: rocks, reeds, lily pads ----------
  const rockMat = kit.material({ color: 0x3f4434, vertexColors: true, roughness: 0.6, clearcoat: 0.4, clearcoatRoughness: 0.2, dirt: { amount: 0.55, color: 0x2f4216, height: 1.2, scale: 0.7 } });
  const rocks = [[-7, -3, 1.0], [-5.2, -6.5, 1.3], [-2.6, -8, 0.8], [1.8, -8.6, 1.1], [3.1, -8.2, 0.6], [6, -5.8, 1.5], [7.4, -2.4, 0.9], [-8.5, -8, 2], [9, -9, 2.2], [0, -11, 0.9], [-5.9, 1.4, 0.6], [6.2, 1.8, 0.55], [-14, -16, 3.6], [-6, -19, 2.4], [4, -20, 3], [13, -17, 4.2], [20, -20, 5], [-22, -19, 5]];
  const rockGeo = speckled(1, { detail: 20, bumpiness: 0.3, seed: 23 });
  instances(rockGeo, rockMat, rocks.length, (o, i) => {
    const [x, z, s] = rocks[i];
    o.position.set(x, Math.max(0, heightAt(x, z)) + s * (z < -12 ? 0 : 0.18), z);
    o.scale.set(s, s * (z < -12 ? 0.3 : 0.5 + rand() * 0.3), s * 0.85);
    o.rotation.set(rand() * 0.3, rand() * 6, rand() * 0.3);
  });
  instances(fleckGeo, rockMat, 420, (o) => {
    let x, z;
    do (x = (rand() - 0.5) * 18), (z = 6 - rand() * 17);
    while (heightAt(x, z) < 0.02);
    const s = 0.02 + rand() ** 3 * 0.15;
    o.position.set(x, heightAt(x, z) + s * 0.25, z);
    o.scale.set(s, s * 0.6, s);
    o.rotation.set(rand(), rand() * 6, rand());
  }, { layer: 1, cast: false });

  const blade = new THREE.PlaneGeometry(0.05, 1, 1, 6).translate(0, 0.5, 0);
  {
    const p = blade.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i);
      p.setXYZ(i, p.getX(i) * (1 - t * 0.9), t, t * t * 0.3);
    }
    blade.computeVertexNormals();
  }
  const tufts = [];
  while (tufts.length < 90) {
    const x = (rand() - 0.5) * 20, z = 5 - rand() * 15;
    const front = z > 2.5 && Math.abs(x) < 2.6; // keep the middle foreground open for text and props
    if (!front && heightAt(x, z) > 0.0) tufts.push([x, z, z > 2.5 ? 0.45 : 0.6 + rand() * 0.8]);
  }
  instances(blade, kit.material({ color: 0x5c7a2c, roughness: 0.5, side: THREE.DoubleSide, sss: { color: 0x9bc43a, strength: 0.25 } }), tufts.length * 14, (o, i) => {
    const [x, z, s] = tufts[(i / 14) | 0];
    const bx = x + (rand() - 0.5) * 0.3, bz = z + (rand() - 0.5) * 0.3;
    o.position.set(bx, heightAt(bx, bz) - 0.03, bz);
    o.rotation.set((rand() - 0.5) * 0.7, rand() * 6, (rand() - 0.5) * 0.7);
    o.scale.set(1, s * (0.5 + rand() * 0.7), 1);
  }, { layer: 1, cast: false });

  const pad = new THREE.CircleGeometry(1, 36, 0.25, Math.PI * 2 - 0.5).rotateX(-Math.PI / 2);
  {
    const p = pad.attributes.position;
    for (let i = 1; i < p.count; i++) p.setY(i, 0.05 + Math.sin(i * 1.7) * 0.025);
    pad.computeVertexNormals();
  }
  const pads = [[-1.9, -2.2, 0.42], [-1.35, -2.6, 0.28], [2.2, -3.4, 0.5], [1.55, -3.1, 0.24], [-4.6, -1.2, 0.5], [4.7, -0.9, 0.4], [-3.6, -3.8, 0.36], [0.4, -5.2, 0.4], [4.2, 2.1, 0.3], [-4.3, 2.3, 0.34]];
  instances(pad, kit.material({ color: 0x2f4a18, roughness: 0.28, clearcoat: 0.8, side: THREE.DoubleSide, sss: { color: 0x6f9a20, strength: 0.15 } }), pads.length, (o, i) => {
    const [x, z, s] = pads[i];
    o.position.set(x, 0.008, z);
    o.scale.setScalar(s);
    o.rotation.y = rand() * 6;
  }, { cast: false });

  // ---------- hackathon leftovers: a marker sign and a half sunk phone ----------
  const canvasTex = (w, h, draw) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    draw(c.getContext("2d"));
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const card = canvasTex(512, 300, (g) => {
    g.fillStyle = "#a57c4d";
    g.fillRect(0, 0, 512, 300);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(${rand() < 0.5 ? "60,38,18" : "215,180,130"},${0.08 + rand() * 0.18})`;
      g.fillRect(rand() * 512, rand() * 300, 2 + rand() * 9, 1 + rand() * 2);
    }
    g.fillStyle = "#15110e";
    g.textAlign = "center";
    g.font = "bold 92px 'Marker Felt', 'Comic Sans MS', cursive";
    g.translate(256, 150);
    g.rotate(-0.04);
    g.fillText("shhhh.", 0, -20);
    g.font = "bold 58px 'Marker Felt', 'Comic Sans MS', cursive";
    g.fillText("hold VERY still", 0, 70);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = `rgba(52,34,18,${0.4 + rand() * 0.5})`;
      g.beginPath();
      g.arc((rand() - 0.5) * 512, 150 - rand() ** 3 * 170, 2 + rand() * 9, 0, 7);
      g.fill();
    }
  });
  const humpMat = kit.material({ color: 0x35261a, roughness: 0.4, clearcoat: 0.6, dirt: { amount: 0.6, color: 0x22160c, height: 1, scale: 2 } });
  const prop = (x, z) => {
    const g = new THREE.Group();
    g.position.set(x, Math.max(0, heightAt(x, z)), z);
    add(g, rockGeo, humpMat, { pos: [0, -0.06, 0], scale: [0.5, 0.11, 0.45] });
    scene.add(g);
    return g;
  };
  const sign = prop(1.15, 2.9);
  sign.rotation.set(-0.12, -0.2, 0.05);
  sign.scale.setScalar(0.82);
  const wood = kit.material({ color: 0x5b4024, roughness: 0.8, dirt: { amount: 0.5, height: 0.6, scale: 2 } });
  add(sign, new THREE.CylinderGeometry(0.035, 0.045, 0.9, 10), wood, { pos: [0, 0.25, -0.04] });
  const cardMat = kit.material({ color: 0x8a6a42, roughness: 0.9 });
  add(sign, new THREE.BoxGeometry(0.94, 0.55, 0.03), [cardMat, cardMat, cardMat, cardMat, new THREE.MeshStandardMaterial({ map: card, roughness: 0.85 }), cardMat], { pos: [0, 0.55, 0] });
  for (const s of [-1, 1]) add(sign, new THREE.BoxGeometry(0.2, 0.07, 0.004), tape, { pos: [s * 0.41, 0.8, 0.019], rot: [0, 0, s * -0.7] });
  add(sign, new THREE.TorusGeometry(0.05, 0.008, 6, 20), tape, { pos: [0, 0.22, -0.03], rot: [Math.PI / 2, 0, 0] });

  const phone = prop(-1.25, 2.8);
  phone.rotation.set(0.1, 0.45, 0.16);
  add(phone, new THREE.BoxGeometry(0.4, 0.06, 0.75), kit.material({ color: 0x0b0c0e, roughness: 0.15, clearcoat: 1, dirt: { amount: 0.45, height: 0.5, scale: 2.5 } }), { pos: [0, 0.06, 0] });
  const screenTex = canvasTex(128, 256, (g) => {
    g.fillStyle = "#04140f";
    g.fillRect(0, 0, 128, 256);
    g.strokeStyle = "#5dffb0";
    g.lineWidth = 4;
    g.beginPath();
    for (let x = 0; x <= 128; x += 2) g.lineTo(x, 128 + Math.sin(x * 0.3) * 30 * Math.exp(-((x - 40) ** 2) / 500));
    g.stroke();
    g.fillStyle = "#5dffb0";
    g.font = "20px monospace";
    g.fillText("still…", 30, 60);
  });
  add(phone, new THREE.PlaneGeometry(0.34, 0.66).rotateX(-Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: screenTex, emissiveIntensity: 0.7, roughness: 0.05, clearcoat: 1 }), { pos: [0, 0.092, 0], cast: false });
  add(phone, new THREE.BoxGeometry(0.55, 0.008, 0.11), tape, { pos: [0.02, 0.096, 0.2], rot: [0, 0.25, 0] });
  const cable = new THREE.CatmullRomCurve3([V(0, 0.06, -0.37), V(-0.1, 0.16, -0.65), V(-0.6, 0.03, -0.6), V(-1.0, 0.1, -0.2), V(-1.5, -0.1, -0.4)]);
  add(phone, new THREE.TubeGeometry(cable, 60, 0.022, 8), kit.material({ color: 0x1565c0, roughness: 0.3, clearcoat: 0.7 }));

  // ---------- mist and drifting pollen (points are skipped by the occlusion pass) ----------
  const dot = canvasTex(128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.5, "rgba(255,255,255,0.4)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  });
  const points = (count, place, params) => {
    const geo = new THREE.BufferGeometry();
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) arr.set(place(i), i * 3);
    geo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    const p = new THREE.Points(geo, new THREE.PointsMaterial({ map: dot, transparent: true, depthWrite: false, ...params }));
    p.frustumCulled = false;
    p.layers.set(1);
    scene.add(p);
    return p;
  };
  const mist = points(70, () => [(rand() - 0.5) * 22, 0.25 + rand() * 0.5, -4 - rand() * 8], { size: 3.2, color: 0xc3ccd0, opacity: 0.11 });
  for (const h of heroes) {
    h.motes = points(36, () => [0, 0, 0], { size: 0.09, opacity: 0, blending: THREE.AdditiveBlending });
    scene.remove(h.motes);
    h.root.add(h.motes);
  }

  // ---------- animation ----------
  const lerp = THREE.MathUtils.lerp;
  const wilt = new THREE.Color(0x4a3218);
  let aspect = 0;

  function petalsPose(h, open, droop, time) {
    for (let i = 0; i < 23; i++) {
      const ring = i < 10 ? 0 : i < 18 ? 1 : 2;
      const n = [10, 8, 5][ring];
      const a = ((i - [0, 10, 18][ring]) / n) * Math.PI * 2 + ring * 0.37;
      const lift = lerp([1.0, 1.3, 1.5][ring], [0.16, 0.55, 1.0][ring], open) - droop * [1.7, 1.9, 1.9][ring] + Math.sin(time * 1.3 + i) * 0.015;
      dummy.position.set(Math.sin(a) * 0.07, 0.04 + ring * 0.035, Math.cos(a) * 0.07);
      dummy.rotation.set(-lift, a, 0, "YXZ");
      dummy.scale.setScalar([0.58, 0.46, 0.3][ring]);
      dummy.updateMatrix();
      h.petals.setMatrixAt(i, dummy.matrix);
    }
    dummy.rotation.order = "XYZ";
    h.petals.instanceMatrix.needsUpdate = true;
  }

  function update(dt, state, time) {
    reflect = (frame = !frame);
    if (camera.aspect !== aspect) {
      aspect = camera.aspect;
      const depth = Math.hypot(CAM[1] - 1, CAM[2] - HERO_Z);
      const x = Math.tan((FOV * Math.PI) / 360) * depth * aspect * HERO_AT;
      heroes[0].root.position.set(-x, 0, HERO_Z);
      heroes[1].root.position.set(x, 0, HERO_Z);
      waterU.uHero.value.set(-x, x);
    }
    const decided = (state.phase === "result" || state.phase === "match") && state.winnerSide > 0;
    const reset = state.phase === "menu" || state.phase === "ready" || state.phase === "countdown";

    for (let side = 0; side < 2; side++) {
      const h = heroes[side], out = side ? 1 : -1;
      if (h.hex !== state.colors[side]) {
        h.hex = state.colors[side];
        for (const m of [h.paint, h.petalMat, h.floatMat]) m.color.set(h.hex);
        h.color.set(h.hex);
        waterU[side ? "uRight" : "uLeft"].value.copy(h.color);
        h.motes.material.color.set(h.hex).lerp(new THREE.Color(0xffffff), 0.45);
      }
      const target = reset || state.phase === "result" || state.phase === "match" ? 1 : THREE.MathUtils.clamp(state.calm[side], 0, 1);
      h.calm += (target - h.calm) * (1 - Math.exp(-dt * 5));
      const shake = 1 - h.calm;
      const won = decided && state.winnerSide === side + 1;
      const lost = decided && !won;
      h.fall = lost ? h.fall + dt : reset ? 0 : h.fall;
      h.bloom += ((won ? 1 : 0) - h.bloom) * (1 - Math.exp(-dt * 2.5));

      // the stack: each stone slides a little further than the one below it
      let dx = 0, dz = 0;
      for (let i = 0; i < 4; i++) {
        const s = h.stones[i];
        const jitter = Math.sin(time * (7 + i * 1.7) + s.phase);
        if (i) {
          dx += shake * (s.lean * 0.3 + jitter * 0.11);
          dz += shake * Math.cos(time * (6 + i) + s.phase) * 0.05;
        }
        const k = Math.min(1, Math.max(0, h.fall - (3 - i) * 0.08) / 0.75); // 0 standing .. 1 landed
        const fallX = i ? out * [0, 0.5, 0.95, 0.55][i] : 0;
        const fallZ = i ? [0, 0.75, 0.45, 1.15][i] : 0;
        const restY = i ? s.half * 0.35 : s.home;
        s.mesh.position.set(lerp(dx, fallX, i ? k : 0), lerp(s.home, restY, k * k) + Math.sin(k * Math.PI) * 0.12 * i, lerp(dz, fallZ, i ? k : 0));
        s.mesh.rotation.set(shake * jitter * 0.05 + (i ? k * (0.3 + i * 0.1) : 0), s.phase * 0.1, i ? shake * (s.lean * 0.24 + jitter * 0.11) - out * k * (0.25 + i * 0.22) : 0);
      }

      const k = Math.min(1, h.fall / 0.9);
      const sway = Math.sin(time * 8.5 + side);
      h.flower.position.set(lerp(dx + shake * sway * 0.05, out * 0.15, k), lerp(h.top - 0.03 - shake * 0.1, 0.08, k * k), lerp(dz + shake * 0.12, 1.35, k));
      h.flower.rotation.set(shake * 0.42 + k * 0.5, h.bloom * time * 0.25, -out * (shake * (0.3 + sway * 0.12) + k * 0.8));
      h.flower.scale.setScalar(1.12 + h.bloom * 0.42);
      const droop = Math.max(shake * 0.95, k);
      petalsPose(h, THREE.MathUtils.clamp(1 - droop * 1.15 + h.bloom * 0.12, 0, 1.1), droop * 0.85, time);
      // a shaken flower fades and browns
      h.petalMat.color.copy(h.color).lerp(wilt, droop * 0.55);
      h.petalMat.emissive.copy(h.color).multiplyScalar(0.12 * h.calm + h.bloom * 0.15);

      // mud flecks: a fountain while shaking, a burst when the stack lands
      const burst = lost ? Math.max(0, 1 - Math.abs(h.fall - 0.9) / 0.6) : 0;
      const amount = Math.max(smooth(shake, 0.15, 0.85), burst);
      h.flecks.visible = amount > 0.01;
      if (h.flecks.visible) {
        for (let i = 0; i < FLECKS; i++) {
          const a = seeds[i * 4] * 6.283, t = (time * (0.9 + seeds[i * 4 + 1] * 0.7) + seeds[i * 4 + 2]) % 1;
          const r = 0.75 + t * (0.4 + seeds[i * 4 + 3] * 0.8);
          dummy.position.set(Math.cos(a) * r, 4 * t * (1 - t) * (0.3 + seeds[i * 4 + 1] * 0.8) * amount, Math.sin(a) * r * 0.8);
          dummy.rotation.set(a, t * 5, 0);
          dummy.scale.setScalar(i < amount * FLECKS ? 0.015 + seeds[i * 4 + 3] * 0.035 : 0);
          dummy.updateMatrix();
          h.flecks.setMatrixAt(i, dummy.matrix);
        }
        h.flecks.instanceMatrix.needsUpdate = true;
      }

      // pollen: a few slow motes when very still, a swirl for the winner
      const glow = Math.max(h.bloom, smooth(h.calm, 0.7, 1) * 0.35) * (1 - k);
      h.motes.material.opacity = glow;
      h.motes.material.size = 0.07 + h.bloom * 0.09;
      const p = h.motes.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const t = (time * 0.12 + i / p.count) % 1, a = i * 2.4 + time * (0.3 + h.bloom * 0.5);
        const r = 0.35 + (i % 7) * 0.09 + t * 0.3 * h.bloom;
        p.setXYZ(i, Math.cos(a) * r, h.top - 0.2 + t * 1.2, Math.sin(a) * r);
      }
      p.needsUpdate = true;

      waterU.uHalo.value.setComponent(side, lost ? Math.max(0, 1 - h.fall) : h.calm ** 4 * (1 + h.bloom * (0.8 + 0.3 * Math.sin(time * 3))));
      waterU.uShake.value.setComponent(side, Math.max(shake, burst, lost ? Math.max(0, 1 - h.fall / 5) * 0.6 : 0));
    }
    waterU.uTime.value = time % 600;
    mist.position.x = Math.sin(time * 0.05) * 1.5;
  }

  return { scene, camera, update };
}
