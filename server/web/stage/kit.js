// Shared look for every game scene: renderer, overcast light, ambient occlusion, dirt and soft-flesh materials.
// Everything is generated in code. No image or model files.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

export { THREE };

/** Deterministic random numbers, so every reload looks the same. */
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

/** Value noise on a tiling grid, drawn to a canvas. Used for dirt, wetness and bumps. */
export function noiseTexture({ size = 1024, scale = 8, octaves = 5, seed = 1, contrast = 1 } = {}) {
  const r = rng(seed);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d");
  const img = g.createImageData(size, size);
  const grids = [];
  for (let o = 0; o < octaves; o++) {
    const n = scale << o;
    grids.push({ n, v: Float32Array.from({ length: n * n }, r) });
  }
  const smooth = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0, amp = 0.5, total = 0;
      for (const { n, v } of grids) {
        const fx = (x / size) * n, fy = (y / size) * n;
        const ix = fx | 0, iy = fy | 0, tx = smooth(fx - ix), ty = smooth(fy - iy);
        const at = (i, j) => v[(j % n) * n + (i % n)];
        const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * tx;
        const b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * tx;
        sum += (a + (b - a) * ty) * amp;
        total += amp;
        amp *= 0.5;
      }
      const value = Math.max(0, Math.min(255, ((sum / total - 0.5) * contrast + 0.5) * 255));
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = value;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

let sharedNoise;
const dirtNoise = () => (sharedNoise ??= noiseTexture({ size: 512, scale: 6, contrast: 1.8, seed: 7 }));

/**
 * A MeshPhysicalMaterial with two extras, both cheap:
 *  dirt: {amount 0..1, color, height, scale} splatter in world space, heavier near the ground (below `height`), matte.
 *  sss:  {color, strength} fake subsurface scattering: light bleeds through thin edges and wraps round the shadow side.
 * Everything else (color, roughness, clearcoat...) passes through to MeshPhysicalMaterial.
 */
export function material({ dirt, sss, ...params } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.6, ...params });
  if (!dirt && !sss) return m;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uNoise: { value: dirtNoise() },
      uDirtColor: { value: new THREE.Color(dirt?.color ?? 0x4a3524) },
      uDirt: { value: new THREE.Vector3(dirt?.amount ?? 0, dirt?.height ?? 1.0, dirt?.scale ?? 0.9) },
      uSssColor: { value: new THREE.Color(sss?.color ?? 0x000000) },
      uSss: { value: sss?.strength ?? 0 },
    });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vKitWorld; varying vec3 vKitNormal;")
      .replace("#include <fog_vertex>", `#include <fog_vertex>
        vec4 kitPos = vec4(transformed, 1.0);
        vec3 kitN = objectNormal;
        #ifdef USE_INSTANCING
          kitPos = instanceMatrix * kitPos; kitN = mat3(instanceMatrix) * kitN;
        #endif
        vKitWorld = (modelMatrix * kitPos).xyz;
        vKitNormal = normalize(mat3(modelMatrix) * kitN);`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec3 vKitWorld; varying vec3 vKitNormal;
        uniform sampler2D uNoise; uniform vec3 uDirtColor; uniform vec3 uDirt; uniform vec3 uSssColor; uniform float uSss;
        float kitTri(vec3 p) {
          vec3 w = pow(abs(vKitNormal), vec3(4.0)); w /= (w.x + w.y + w.z);
          return texture2D(uNoise, p.yz).r * w.x + texture2D(uNoise, p.xz).r * w.y + texture2D(uNoise, p.xy).r * w.z;
        }
        float kitDirt = 0.0;`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        if (uDirt.x > 0.0) {
          float low = 1.0 - smoothstep(0.0, uDirt.y, vKitWorld.y);
          float n = kitTri(vKitWorld * uDirt.z) * 0.7 + kitTri(vKitWorld * uDirt.z * 4.3) * 0.3;
          kitDirt = smoothstep(0.62 - uDirt.x * 0.25 - low * 0.3, 0.72, n);
          diffuseColor.rgb = mix(diffuseColor.rgb, uDirtColor * (0.6 + n * 0.8), kitDirt);
        }`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.95, kitDirt);")
      .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        if (uSss > 0.0) {
          float rim = pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 2.0);
          reflectedLight.indirectDiffuse += uSssColor * uSss * (0.18 + rim * 0.9) * (1.0 - kitDirt);
        }`);
  };
  m.customProgramCacheKey = () => "kit";
  return m;
}

/** A rounded, slightly irregular lump: pebbles, clay, clods. Smooth normals. */
export function lump(radius, { detail = 24, bumpiness = 0.18, seed = 1, squash = [1, 1, 1] } = {}) {
  const r = rng(seed);
  const dirs = Array.from({ length: 9 }, () => ({ d: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), a: (r() - 0.5) * 2, f: 1.5 + r() * 4, p: r() * 6 }));
  const geo = new THREE.SphereGeometry(radius, detail * 2, detail);
  const v = new THREE.Vector3();
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const u = v.clone().normalize();
    let k = 0;
    for (const { d, a, f, p } of dirs) k += Math.sin(u.dot(d) * f * 2 + p) * a;
    v.multiplyScalar(1 + (k / dirs.length) * bumpiness * 3);
    pos.setXYZ(i, v.x * squash[0], v.y * squash[1], v.z * squash[2]);
  }
  geo.computeVertexNormals();
  return geo;
}

/** The muddy floor shared by all arenas: uneven, wet puddles with sharp highlights, scattered clods. */
export function mudGround({ size = 60, seed = 3, color = 0x2e1f13, puddles = 0.2, clods = 900 } = {}) {
  const group = new THREE.Group();
  const height = noiseTexture({ size: 512, scale: 4, seed, contrast: 1.6 });
  const data = height.image.getContext("2d").getImageData(0, 0, 512, 512).data;
  const sample = (u, v) => data[((Math.min(511, v * 511) | 0) * 512 + (Math.min(511, u * 511) | 0)) * 4] / 255;
  const geo = new THREE.PlaneGeometry(size, size, 256, 256);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const base = new THREE.Color(color), c = new THREE.Color();
  const level = (x, z) => (sample(x / size + 0.5, z / size + 0.5) - 0.5) * 0.9 - 0.05 + (sample((x * 6) / size % 1 + (x < 0 ? 1 : 0), (z * 6) / size % 1 + (z < 0 ? 1 : 0)) - 0.5) * 0.16;
  for (let i = 0; i < pos.count; i++) {
    const h = level(pos.getX(i), pos.getZ(i));
    pos.setY(i, h);
    c.copy(base).multiplyScalar(0.7 + (h + 0.5) * 0.7);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const bump = noiseTexture({ size: 512, scale: 16, seed: seed + 1, contrast: 1.4 });
  bump.repeat.set(10, 10);
  const grain = noiseTexture({ size: 1024, scale: 8, octaves: 6, seed: seed + 5, contrast: 2.6 });
  grain.repeat.set(9, 9);
  grain.colorSpace = THREE.SRGBColorSpace;
  const ground = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ map: grain, color: new THREE.Color(2.1, 1.75, 1.4), vertexColors: true, roughness: 0.9, bumpMap: bump, bumpScale: 6, envMapIntensity: 0.35, specularIntensity: 0.35 }));
  ground.receiveShadow = true;
  group.add(ground);
  // water table: flat and glossy, shows wherever the mud dips below it
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2),
    new THREE.MeshPhysicalMaterial({ color: 0x140d07, roughness: 0.03, transparent: true, opacity: 0.88, envMapIntensity: 0.9 }),
  );
  water.position.y = -0.05 - (0.5 - puddles) * 0.5;
  water.receiveShadow = true;
  group.add(water);
  const r = rng(seed + 2);
  const stones = new THREE.InstancedMesh(lump(1, { detail: 8, bumpiness: 0.35, seed }), new THREE.MeshPhysicalMaterial({ color: 0x4d3b2a, roughness: 0.85 }), clods);
  const o = new THREE.Object3D();
  for (let i = 0; i < clods; i++) {
    const x = (r() - 0.5) * 24, z = (r() - 0.5) * 24, s = 0.02 + r() ** 3 * 0.16;
    o.position.set(x, level(x, z) + s * 0.3, z);
    o.scale.set(s, s * 0.6, s);
    o.rotation.set(r(), r() * 6, r());
    o.updateMatrix();
    stones.setMatrixAt(i, o.matrix);
  }
  stones.castShadow = stones.receiveShadow = true;
  group.add(stones);
  group.userData.heightAt = level;
  return group;
}

/** A grey sky: bright overhead, hazy horizon, brown bounce from below. Also lights the scene. */
function overcastSky() {
  return new THREE.Mesh(
    new THREE.SphereGeometry(200, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: `varying vec3 vDir;
        float h(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
        float n(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x), mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x), f.y),
                     mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x), mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x), f.y), f.z); }
        void main(){
          vec3 d = normalize(vDir);
          float up = d.y;
          vec3 cloudP = d / (abs(d.y) + 0.25);
          float cloud = n(cloudP * 2.0) * 0.6 + n(cloudP * 5.0) * 0.3 + n(cloudP * 13.0) * 0.1;
          vec3 horizon = vec3(0.50, 0.52, 0.53);
          vec3 sky = mix(horizon, vec3(0.78, 0.81, 0.86), smoothstep(0.0, 0.8, up)) * (0.82 + cloud * 0.36);
          vec3 ground = vec3(0.16, 0.12, 0.09);
          gl_FragColor = vec4(mix(ground, sky, smoothstep(-0.08, 0.04, up)), 1.0);
        }`,
    }),
  );
}

/** Performance knobs for the backdrop. */
// The judge screen inside the phone app draws a lighter picture: that phone may also be running the game.
const lite = typeof location !== "undefined" && new URLSearchParams(location.search).has("server");

export const PERF = lite ? { maxFps: 30, maxPixels: 6e5, msaa: 0, aoScale: 0.5, aoSamples: 4, shadowEvery: 8 } : {
  maxFps: 60,
  maxPixels: 1.7e6, // drawn pixels per frame; the browser scales up to the screen
  msaa: 4,
  aoScale: 0.5, // ambient occlusion is soft, so it can be computed at half size
  aoSamples: 8,
  shadowEvery: 3, // frames between shadow map redraws
};

/** A scene already lit by the overcast sky, with haze and one soft shadow. */
export function overcastScene(renderer, { fog = 0.018, sun = 2.0 } = {}) {
  const scene = new THREE.Scene();
  const sky = overcastSky();
  const env = new THREE.Scene();
  env.add(sky.clone());
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(env, 0.02, 0.1, 500).texture;
  pmrem.dispose();
  scene.add(sky);
  scene.fog = new THREE.FogExp2(0x80858a, fog);
  scene.add(new THREE.HemisphereLight(0xcfd8e6, 0x3a2a1c, 0.35));
  const light = new THREE.DirectionalLight(0xeef1f6, sun);
  light.position.set(-4, 9, 5);
  light.castShadow = true;
  light.shadow.mapSize.set(1536, 1536);
  light.shadow.radius = 8;
  light.shadow.blurSamples = 8;
  light.shadow.bias = -0.0004;
  Object.assign(light.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 30 });
  scene.add(light);
  return scene;
}

/** Renderer with ambient occlusion, held to a pixel budget. Drops resolution further by itself if frames get slow. */
export function createRenderer(canvas) {
  // no canvas antialiasing: the composer's own target is multisampled instead
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.shadowMap.autoUpdate = false; // otherwise it is redrawn twice a frame (colour pass and occlusion pass)
  const composer = new EffectComposer(renderer);
  composer.renderTarget1.samples = composer.renderTarget2.samples = PERF.msaa;
  const renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
  const ao = new GTAOPass(renderPass.scene, renderPass.camera);
  ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1, samples: PERF.aoSamples });
  ao.blendIntensity = 1;
  ao.enabled = !lite; // ambient occlusion is the costliest pass
  composer.addPass(renderPass);
  composer.addPass(ao);
  composer.addPass(new OutputPass());

  let scale = 1, slow = 0, frames = 0, tick = 0, since = performance.now();
  const stats = { fps: 0, ratio: 1, calls: 0, triangles: 0 };
  function resize(camera) {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
    const ratio = Math.min(devicePixelRatio, Math.sqrt(PERF.maxPixels / (w * h))) * scale;
    stats.ratio = Math.round(ratio * 100) / 100;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(ratio);
    composer.setSize(w, h);
    ao.setSize(Math.round(w * ratio * PERF.aoScale), Math.round(h * ratio * PERF.aoScale));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  let lastSize = "";
  function render(scene, camera) {
    const key = `${canvas.clientWidth}x${canvas.clientHeight}@${scale}x${devicePixelRatio}:${camera.uuid}`;
    const changed = key !== lastSize;
    if (changed) (lastSize = key), resize(camera);
    renderPass.scene = ao.scene = scene;
    renderPass.camera = ao.camera = camera;
    renderer.shadowMap.needsUpdate = changed || tick++ % PERF.shadowEvery === 0;
    renderer.info.autoReset = false;
    renderer.info.reset();
    composer.render();
    frames++;
    const now = performance.now();
    if (now - since > 1000) {
      stats.fps = Math.round((frames * 1000) / (now - since));
      stats.calls = renderer.info.render.calls;
      stats.triangles = renderer.info.render.triangles;
      slow = stats.fps < 45 && now - since < 1500 ? slow + 1 : 0; // a long gap means a hidden page, not a slow one
      if (slow >= 3 && scale > 0.6) (scale -= 0.15), (slow = 0);
      frames = 0;
      since = now;
    }
  }
  return { renderer, render, stats };
}
