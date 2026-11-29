// Studio lighting and procedural surface finishes: what makes metal read as machined metal.
import * as THREE from 'three';

const TAU = Math.PI * 2;

// ───────────── noise ─────────────
function hash(i, j, seed) {
  let n = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x, y, p, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const w = i => ((i % p) + p) % p;
  const a = hash(w(xi), w(yi), seed), b = hash(w(xi + 1), w(yi), seed), c = hash(w(xi), w(yi + 1), seed), d = hash(w(xi + 1), w(yi + 1), seed);
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, oct, p, seed) {
  let s = 0, amp = .5, f = 1;
  for (let o = 0; o < oct; o++) { s += amp * vnoise(x * f, y * f, p * f, seed + o * 17); amp *= .5; f *= 2; }
  return s;
}

// ───────────── texture builders ─────────────
function field(w, h, fn) {
  const H = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) H[y * w + x] = fn(x, y);
  return H;
}
function dataTex(data, w, h, repeat) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
function normalTex(H, w, h, strength, repeat = true) {
  const d = new Uint8Array(w * h * 4);
  const at = (x, y) => H[(repeat ? ((y + h) % h) : Math.min(h - 1, Math.max(0, y))) * w + (repeat ? ((x + w) % w) : Math.min(w - 1, Math.max(0, x)))];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    d[i] = (-dx / l * .5 + .5) * 255; d[i + 1] = (dy / l * .5 + .5) * 255; d[i + 2] = (1 / l * .5 + .5) * 255; d[i + 3] = 255;
  }
  return dataTex(d, w, h, repeat);
}
function grayTex(H, w, h, lo, hi, repeat = true) {
  const d = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { const v = (lo + (hi - lo) * Math.min(1, Math.max(0, H[i]))) * 255; d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  return dataTex(d, w, h, repeat);
}

export function buildLook(renderer, scene) {
  // ───────────── studio environment: soft boxes and strip lights ─────────────
  const env = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(30, 16, 30), new THREE.MeshBasicMaterial({color: new THREE.Color('#9a958e'), side: THREE.BackSide}));
  room.position.y = 5; env.add(room);
  const floorCard = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshBasicMaterial({color: new THREE.Color('#4a4540')}));
  floorCard.rotation.x = -Math.PI / 2; floorCard.position.y = -2.9; env.add(floorCard);
  const panel = (w, h, k, color, pos, look) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide}));
    m.position.set(...pos); m.lookAt(...look); env.add(m);
  };
  panel(12, 7, 7, '#fff8ef', [0, 12.8, 2], [0, 0, 0]);          // overhead soft box
  panel(1.4, 10, 12, '#ffffff', [-12, 5, 4], [0, 3, 0]);        // key strip, left
  panel(5, 8, 3.2, '#ffe7cc', [12.5, 4, 3], [0, 3, 0]);         // warm fill, right
  panel(14, 1.0, 9, '#eef3ff', [0, 7, -14], [0, 3, 0]);         // rim strip behind
  panel(9, 2.4, 2.6, '#ffffff', [0, 2.5, 14], [0, 3, 0]);       // low front card
  { const m = new THREE.Mesh(new THREE.CircleGeometry(1.1, 32), new THREE.MeshBasicMaterial({color: new THREE.Color('#fff3e0').multiplyScalar(9), side: THREE.DoubleSide})); m.position.set(7, 10, 8); m.lookAt(0, 0, 0); env.add(m); }  // round hot spot for sparkle
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(env, .02).texture;
  scene.environmentIntensity = .85;

  // ───────────── finishes ─────────────
  const T = {};
  // Linear brushing.
  {
    const w = 512, row = new Float32Array(w);
    for (let y = 0; y < w; y++) row[y] = hash(y, 3, 9);
    const H = field(w, w, (x, y) => .55 * row[y] + .3 * vnoise(x / 64, y * 1.0, w / 64, 4) + .15 * vnoise(x / 8, y, w / 8, 5));
    T.brushN = normalTex(H, w, w, .9); T.brushR = grayTex(H, w, w, .78, 1.0);
  }
  // Circular graining (wheels, spools, flywheel): UVs are centred on the part.
  {
    const w = 1024, ringAmp = Array.from({length: 1200}, (_, i) => hash(i, 7, 2));
    const H = field(w, w, (x, y) => {
      const r = Math.hypot(x - w / 2, y - w / 2) * 2.2, i = Math.floor(r), f = r - i;
      const a = ringAmp[i % 1200] * (1 - f) + ringAmp[(i + 1) % 1200] * f;
      return .7 * a + .3 * vnoise(x / 40, y / 40, 1e6, 8);
    });
    T.circN = normalTex(H, w, w, 1.6, false); T.circR = grayTex(H, w, w, .75, 1.0, false);
  }
  // Côtes de Genève on the movement plate: straight bands, each swept with arcs.
  {
    const w = 2048, h = 512, PW = 36, PH = 7, BAND = 1.15;
    const H = field(w, h, (px, py) => {
      const X = px / w * PW, Y = py / h * PH;
      const k = Math.floor(X / BAND), u = X - k * BAND - BAND / 2;
      const step = .62, v = ((Y + k * .21) % step + step) % step - step / 2;
      const d = Math.hypot(u + BAND * 1.25, v * 1.6);
      const grain = .5 + .5 * Math.sin(d * 90 + hash(k, 1, 3) * 6);
      return 2.2 * (u / BAND) * (u / BAND) + .025 * grain + .015 * vnoise(X * 20, Y * 20, 1e6, 11);
    });
    T.genevaN = normalTex(H, w, h, 1.2, false); T.genevaR = grayTex(field(w, h, (px, py) => {
      const X = px / w * PW, k = Math.floor(X / BAND), u = Math.abs(X - k * BAND - BAND / 2) / (BAND / 2);
      return .3 + .5 * u * u + .1 * vnoise(px / 30, py / 30, 1e6, 12);
    }), w, h, .5, 1.0, false);
  }
  // Porcelain glaze: gentle orange peel and the odd waviness of a fired surface.
  {
    const w = 512;
    const H = field(w, w, (x, y) => .7 * fbm(x / 64, y / 64, 4, 8, 21) + .3 * fbm(x / 10, y / 10, 2, 51.2, 33));
    T.peelN = normalTex(H, w, w, 1.4);
  }
  // Handling marks: soft smudges that vary the sheen of brass and gold.
  {
    const w = 512;
    const H = field(w, w, (x, y) => { const n = fbm(x * 6 / w, y * 6 / w, 5, 6, 41); return n * n * 1.6; });
    T.smudgeR = grayTex(H, w, w, .72, 1.25);
  }
  // Frosted gilding on bridges.
  {
    const w = 256;
    const H = field(w, w, (x, y) => hash(x, y, 77) * .6 + .4 * vnoise(x / 6, y / 6, w / 6, 78));
    T.frostN = normalTex(H, w, w, .5); T.frostR = grayTex(H, w, w, .85, 1.0);
  }
  // Mahogany lagging.
  {
    const c = document.createElement('canvas'); c.width = 512; c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = '#5a2716'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 180; i++) {
      const y0 = Math.random() * 512, amp = 2 + Math.random() * 6, f = .004 + Math.random() * .01, ph = Math.random() * 6;
      g.strokeStyle = `rgba(${30 + Math.random() * 40},${10 + Math.random() * 12},${6 + Math.random() * 8},${.15 + Math.random() * .3})`;
      g.lineWidth = .5 + Math.random() * 2;
      g.beginPath();
      for (let x = 0; x <= 512; x += 8) { const yy = y0 + Math.sin(x * f + ph) * amp; x ? g.lineTo(x, yy) : g.moveTo(x, yy); }
      g.stroke();
    }
    T.wood = new THREE.CanvasTexture(c); T.wood.colorSpace = THREE.SRGBColorSpace; T.wood.wrapS = T.wood.wrapT = THREE.RepeatWrapping;
  }

  const rep = (t, x, y = x) => { const c = t.clone(); c.repeat.set(x, y); c.needsUpdate = true; return c; };
  const P = THREE.MeshPhysicalMaterial, S = THREE.MeshStandardMaterial;
  const M = {
    porcelain: new P({color: '#f6f3ed', roughness: .32, clearcoat: 1, clearcoatRoughness: .07, normalMap: rep(T.peelN, .22), normalScale: new THREE.Vector2(.12, .12), clearcoatNormalMap: rep(T.peelN, .22), clearcoatNormalScale: new THREE.Vector2(.18, .18), sheen: .2, sheenColor: new THREE.Color('#fff4e6')}),
    chrome: new S({color: '#f2f4f6', metalness: 1, roughness: .07, roughnessMap: T.smudgeR}),
    polished: new S({color: '#dfe2e6', metalness: 1, roughness: .1, roughnessMap: T.smudgeR}),
    steel: new S({color: '#bcc0c6', metalness: 1, roughness: .3, roughnessMap: T.brushR, normalMap: T.brushN, normalScale: new THREE.Vector2(.25, .25)}),
    darkSteel: new S({color: '#71757b', metalness: 1, roughness: .36, roughnessMap: T.brushR, normalMap: T.brushN, normalScale: new THREE.Vector2(.25, .25)}),
    brass: new S({color: '#d9b26a', metalness: 1, roughness: .2, roughnessMap: T.smudgeR}),
    brassBrushed: new S({color: '#d2aa62', metalness: 1, roughness: .32, roughnessMap: T.brushR, normalMap: T.brushN, normalScale: new THREE.Vector2(.3, .3)}),
    oldBrass: new S({color: '#ae8a46', metalness: 1, roughness: .38, roughnessMap: T.smudgeR}),
    copper: new S({color: '#d4865a', metalness: 1, roughness: .24, roughnessMap: T.smudgeR}),
    // Movement finishes.
    gold: new S({color: '#e2bd72', metalness: 1, roughness: .2, roughnessMap: T.circR, normalMap: T.circN, normalScale: new THREE.Vector2(.35, .35)}),
    goldEdge: new S({color: '#f0cd85', metalness: 1, roughness: .06}),
    rhodium: new S({color: '#d6d9dd', metalness: 1, roughness: .18, roughnessMap: T.circR, normalMap: T.circN, normalScale: new THREE.Vector2(.35, .35)}),
    frost: new S({color: '#c9ccd1', metalness: 1, roughness: .4, roughnessMap: T.frostR, normalMap: T.frostN, normalScale: new THREE.Vector2(.4, .4)}),
    gilt: new S({color: '#d8b56e', metalness: 1, roughness: .42, roughnessMap: T.frostR, normalMap: T.frostN, normalScale: new THREE.Vector2(.4, .4)}),
    plate: new S({color: '#5d6168', metalness: 1, roughness: .26, roughnessMap: T.genevaR, normalMap: T.genevaN, normalScale: new THREE.Vector2(.5, .5)}),
    blued: new P({color: '#2a4fc4', metalness: 1, roughness: .16, iridescence: .7, iridescenceIOR: 1.8, iridescenceThicknessRange: [260, 420]}),
    ruby: new P({color: '#a30f2b', metalness: 0, roughness: .03, clearcoat: 1, clearcoatRoughness: 0, ior: 1.76, specularIntensity: 1, emissive: '#3a0008', emissiveIntensity: .6}),
    wood: new P({map: rep(T.wood, 1, 1), roughness: .4, clearcoat: .9, clearcoatRoughness: .12}),
    rubber: new S({color: '#1d1e20', roughness: .7}),
    cavity: new S({color: '#2e2a25', metalness: .6, roughness: .55}),
    ink: new S({color: '#151515', roughness: .8}),
    enamel: new P({color: '#f7f3e8', roughness: .12, clearcoat: 1, clearcoatRoughness: .03}),
    black: new P({color: '#121315', roughness: .2, metalness: .3, clearcoat: 1}),
  };
  return {M, T};
}

// Vignette and a faint photographic grain after tone mapping.
export const FinishShader = {
  uniforms: {tDiffuse: {value: null}, amount: {value: .32}},
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float amount; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 d = vUv - .5; d.x *= 1.25;
      c.rgb *= mix(1.0, smoothstep(.95, .25, length(d)), amount);
      c.rgb += (h(gl_FragCoord.xy) - .5) * .018;
      gl_FragColor = c;
    }`,
};
