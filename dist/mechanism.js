// The moving parts behind a theme's window, built from the theme's mechanism spec and
// drawn in an orthographic front view. One unit = one design pixel; world y = -design y.
// A theme only describes where things are and what they are made of; motion is shared.
import * as THREE from 'three';
import {buildLook} from './look.js';

const TAU = Math.PI * 2;
const V2 = (x, y) => new THREE.Vector2(x, y);

export function buildMechanism(canvas, spec, box) {
  const [BX, BY, BW, BH] = box;
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, alpha: true, preserveDrawingBuffer: true});
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = spec.exposure ?? .9;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const {T} = buildLook(renderer, scene);
  scene.environmentIntensity = spec.envIntensity ?? 1;
  const camera = new THREE.OrthographicCamera(BX, BX + BW, -BY, -(BY + BH), -200, 200);
  camera.position.z = 100;

  const key = new THREE.DirectionalLight(spec.light?.color ?? '#fffaf2', spec.light?.intensity ?? 1.6);
  key.position.set(BX + 200, -BY + 80, 140); key.target.position.set(BX + 250, -(BY + BH / 2), 0);
  key.castShadow = true; key.shadow.mapSize.set(2048, 512);
  Object.assign(key.shadow.camera, {left: -480, right: 480, top: 90, bottom: -90, near: 1, far: 400});
  key.shadow.radius = 6; key.shadow.bias = -.0005;
  scene.add(key, key.target);
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(BW + 100, BH + 60), new THREE.ShadowMaterial({opacity: spec.shadow ?? .38}));
  catcher.position.set(BX + BW / 2, -(BY + BH / 2), 0); catcher.receiveShadow = true; scene.add(catcher);

  // Palette: every theme names its metals; the finishes (grain, polish) are shared.
  const P = Object.assign({
    metal: '#d3cec6', edge: '#ebe7e0', dark: '#9d9890', face: '#d9d4cc', polished: '#e7e3dc',
    rim: '#cdb187', spring: '#7d9cc8', springGlow: '#1d3255', ruby: '#a3122f', slot: '#4a4744',
  }, spec.palette);
  const std = (color, rough, extra = {}) => new THREE.MeshStandardMaterial({color, metalness: 1, roughness: rough, ...extra});
  const grained = color => std(color, .34, {roughnessMap: T.circR, normalMap: T.circN, normalScale: V2(.25, .25)});
  const MAT = {};
  const mat = name => {
    if (MAT[name]) return MAT[name];
    const c = P[name] ?? name;
    if (name === 'spring') return (MAT[name] = new THREE.MeshStandardMaterial({color: P.spring, metalness: .6, roughness: .3, emissive: P.springGlow, emissiveIntensity: .35}));
    if (name === 'ruby') return (MAT[name] = new THREE.MeshPhysicalMaterial({color: P.ruby, roughness: .05, clearcoat: 1, clearcoatRoughness: 0, emissive: '#3a0410', emissiveIntensity: .5}));
    if (name === 'slot') return (MAT[name] = new THREE.MeshStandardMaterial({color: P.slot, roughness: .5}));
    const rough = {metal: .34, edge: .16, dark: .3, face: .24, polished: .12, rim: .22}[name] ?? .25;
    return (MAT[name] = name === 'metal' || name.endsWith('Grain') ? grained(P[name.replace('Grain', '')] ?? c) : std(c, rough));
  };
  const pair = (a, b) => [mat(a), mat(b)];

  const add = (geo, m, parent = scene, pos = [0, 0, 0], rotZ = 0) => {
    const o = new THREE.Mesh(geo, m); o.position.set(...pos); o.rotation.z = rotZ; o.castShadow = true; parent.add(o); return o;
  };
  const group = (x, y, z = 0) => { const g = new THREE.Group(); g.position.set(x, -y, z); scene.add(g); return g; };
  const extrude = (sh, d, bev = .5, seg = 2, curve = 24) => new THREE.ExtrudeGeometry(sh, {depth: d, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelSegments: seg, curveSegments: curve});
  const lathe = (pts, seg = 64) => new THREE.LatheGeometry(pts.map(([r, z]) => V2(r, z)), seg).rotateX(Math.PI / 2);
  const remap = (g, R) => { const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (2 * R) + .5, p.getY(i) / (2 * R) + .5); return g; };
  const hole = (r, x = 0, y = 0) => { const p = new THREE.Path(); p.absarc(x, y, r, 0, TAU, true); return p; };
  const spokeHoles = (sh, spokes, rimIn, hub, sw, ang = 0) => {
    for (let k = 0; k < spokes; k++) {
      const a0 = k * TAU / spokes + ang, span = TAU / spokes, go = sw / (2 * rimIn), gi = sw / (2 * hub), p = new THREE.Path();
      p.moveTo(hub * Math.cos(a0 + gi), hub * Math.sin(a0 + gi));
      p.lineTo(rimIn * Math.cos(a0 + go), rimIn * Math.sin(a0 + go));
      p.absarc(0, 0, rimIn, a0 + go, a0 + span - go, false);
      p.lineTo(hub * Math.cos(a0 + span - gi), hub * Math.sin(a0 + span - gi));
      p.absarc(0, 0, hub, a0 + span - gi, a0 + gi, true);
      sh.holes.push(p);
    }
  };
  function teeth(N, m) {
    const rp = m * N / 2, ra = rp + m, rd = rp - 1.25 * m, s = TAU / N, sh = new THREE.Shape();
    for (let i = 0; i < N; i++) {
      const c = i * s;
      [[rd, -.5], [rd, -.28], [rp, -.2], [ra - .3 * m, -.14], [ra, -.07], [ra, .07], [ra - .3 * m, .14], [rp, .2], [rd, .28]].forEach(([r, f], k) => {
        const x = r * Math.cos(c + f * s), y = r * Math.sin(c + f * s);
        if (!i && !k) sh.moveTo(x, y); else sh.lineTo(x, y);
      });
    }
    sh.closePath();
    return {sh, ra, rd};
  }
  const jewel = (parent, x, y, z, r) => { const j = add(new THREE.SphereGeometry(r, 24, 12, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, .6), mat('ruby'), parent, [x, y, z]); j.castShadow = false; return j; };
  const domeScrew = (parent, x, y, z, r, slots = 3) => {
    add(lathe([[0, 0], [r, 0], [r, .15 * r], [.85 * r, .36 * r], [.45 * r, .48 * r], [0, .5 * r]], 32), mat('polished'), parent, [x, y, z]);
    for (let k = 0; k < slots; k++) add(new THREE.BoxGeometry(r * .8, r * .15, .8).translate(r * .4, 0, 0), mat('slot'), parent, [x, y, z + r * .5], Math.PI / 2 + k * TAU / slots);
  };
  const meshPhase = (Na, Nb, phi) => th => phi + Math.PI + .5 * TAU / Nb - (Na / Nb) * (th - phi);

  // ── gear train: the first gear is placed, each next one meshes with the previous toward its target ──
  const train = [];
  if (spec.train) {
    const m = spec.train.module;
    let prev = null;
    for (const g of spec.train.gears) {
      let c;
      if (g.at) c = V2(...g.at);
      else { const dir = V2(g.toward[0] - prev.c.x, g.toward[1] - prev.c.y).normalize(); c = prev.c.clone().addScaledVector(dir, m * (prev.N + g.N) / 2); }
      const G = group(c.x, c.y, g.z ?? 4);
      const {sh, ra, rd} = teeth(g.N, m);
      const metal = g.metal ?? 'metal', edge = g.edge ?? 'edge', face = g.face ?? 'face';
      if (g.type === 'spoked') {
        spokeHoles(sh, g.spokes ?? 6, g.rimIn ?? rd - 7, g.hub ?? 11, g.spokeW ?? 4.6, (g.spokeAngle ?? 0) * Math.PI / 180);
        add(remap(extrude(sh, 3, .7), ra), pair(metal, edge), G);
        add(new THREE.TorusGeometry((g.rimIn ?? rd - 7) + 1, .9, 8, 128), mat(edge), G, [0, 0, 3.8]);
        const h = g.hub ?? 11;
        add(lathe([[0, 0], [h + 1, 0], [h + 1, 2.6], [h - .3, 3.6], [h * .82, 3.8], [h * .75, 4.4], [h * .7, 6], [h * .48, 7.6], [h * .22, 8.4], [0, 8.6]], 64), mat(face), G, [0, 0, 2]);
      } else {
        sh.holes.push(hole(rd - 2));
        add(remap(extrude(sh, 3, .6), ra), pair(metal, edge), G);
        const R = rd - 1.4;
        add(lathe([[0, 0], [R, 0], [R, 2.8], [R * .92, 4.4], [R * .86, 4.4], [R * .79, 3.4], [R * .43, 5.2], [R * .37, 6.4], [R * .27, 9], [R * .13, 10], [0, 10.3]], 96), mat(face), G, [0, 0, .2]);
        if (g.nut) add(new THREE.CylinderGeometry(R * .32, R * .32, 3.6, 6).rotateX(Math.PI / 2), mat('polished'), G, [0, 0, 8.6]);
        if (g.key !== false) add(new THREE.BoxGeometry(2.4, 6, 2), mat('polished'), G, [0, -R * .43, 6]);
      }
      if (g.jewel) jewel(G, 0, 0, g.type === 'spoked' ? 10.4 : 10.8, g.jewel);
      const entry = {G, N: g.N, c, phase: null};
      if (prev) entry.phase = meshPhase(prev.N, g.N, Math.atan2(-(c.y - prev.c.y), c.x - prev.c.x));
      train.push(entry); prev = entry;
    }
  }

  // ── balance and hairspring; the cock may be modelled or left to the theme's artwork above ──
  let bal = null, spring = null;
  if (spec.balance) {
    const B = spec.balance, BC = V2(...B.at);
    bal = group(BC.x, BC.y, 3);
    const ring = new THREE.Shape(); ring.absarc(0, 0, B.rimOut, 0, TAU, false); ring.holes.push(hole(B.rimIn));
    add(extrude(ring, 2.4, .6, 2, 160), mat('rim'), bal);
    const arms = B.arms ?? 3;
    for (let k = 0; k < arms; k++) {
      const arm = new THREE.Shape(); arm.moveTo(0, -1.5); arm.lineTo(B.rimIn + .9, -1.3); arm.lineTo(B.rimIn + .9, 1.3); arm.lineTo(0, 1.5); arm.closePath();
      add(extrude(arm, 1.8, .4, 1, 4), mat('rim'), bal, [0, 0, .3], Math.PI / 2 + k * TAU / arms);
    }
    add(new THREE.CylinderGeometry(6, 6, 3, 32).rotateX(Math.PI / 2), mat('rim'), bal, [0, 0, 1.5]);
    const S = B.spring, n = S.turns * 90, pts = [];
    for (let i = 0; i <= n; i++) { const f = i / n, a = f * S.turns * TAU, r = S.rin + (S.rout - S.rin) * f; pts.push(new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), 0)); }
    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, S.wire, 4, false);
    const base = geo.attributes.position.array.slice(), frac = new Float32Array(base.length / 3);
    for (let i = 0; i < frac.length; i++) frac[i] = Math.min(1, Math.max(0, (Math.hypot(base[i * 3], base[i * 3 + 1]) - S.rin) / (S.rout - S.rin)));
    add(geo, mat('spring'), scene, [BC.x, -BC.y, 7]).castShadow = false;
    spring = {geo, base, frac};
    if (B.cock) {
      const C = B.cock, sh = new THREE.Shape(), L = C.left - BC.x, R = C.right - BC.x, h0 = C.end ?? 10, h1 = C.waist ?? 4.6;
      sh.moveTo(L, -h0); sh.lineTo(L + 20, -h0); sh.bezierCurveTo(L + 38, -h0, L + 50, -h1, L + 64, -h1); sh.lineTo(R - 64, -h1);
      sh.bezierCurveTo(R - 50, -h1, R - 38, -h0, R - 20, -h0); sh.lineTo(R, -h0); sh.lineTo(R, h0); sh.lineTo(R - 20, h0);
      sh.bezierCurveTo(R - 38, h0, R - 50, h1, R - 64, h1); sh.lineTo(L + 64, h1); sh.bezierCurveTo(L + 50, h1, L + 38, h0, L + 20, h0); sh.lineTo(L, h0); sh.closePath();
      const cock = group(BC.x, BC.y, 11);
      add(extrude(sh, 2.4, .9, 3, 24), pair('face', 'polished'), cock);
      add(lathe([[0, 0], [11, 0], [11, 1.4], [9.6, 3.2], [7, 3.6], [0, 3.6]], 64), mat('polished'), cock, [0, 0, 2.6]);
      jewel(cock, 0, 0, 5.4, 5.4);
      for (const sx of C.screws) domeScrew(cock, sx - BC.x, 0, 3, 6.6);
    }
  }

  // ── escape wheel and pallet ──
  let EW = null, pallet = null, EC = null;
  if (spec.escape) {
    const E = spec.escape; EC = V2(...E.at);
    if (E.pallet !== false) {
      pallet = group(EC.x, EC.y + 13, 1.5);
      const sh = new THREE.Shape(); sh.moveTo(-13, 2); sh.lineTo(13, 2); sh.lineTo(11, -3); sh.lineTo(-11, -3); sh.closePath();
      add(extrude(sh, 1.6, .3, 1, 4), mat('dark'), pallet);
      for (const x of [-9, 9]) add(new THREE.BoxGeometry(3.2, 4.6, 2), mat('ruby'), pallet, [x, 1.5, 1.6]);
    }
    EW = group(EC.x, EC.y, 4);
    let sh;
    if (E.teeth === 'gear') sh = teeth(E.N, E.module).sh;
    else {
      const N = E.N, R = E.R, root = E.root, s = TAU / N; sh = new THREE.Shape();
      for (let i = 0; i < N; i++) {
        const a = i * s;
        [[root, 0], [root + 1.2, .04], [R - 1.5, .2], [R, .3], [R - .4, .38], [R - 2.4, .34], [root + 1.2, .24], [root, .26]].forEach(([r, f], k) => {
          const x = r * Math.cos(a + f * s), y = r * Math.sin(a + f * s);
          if (!i && !k) sh.moveTo(x, y); else sh.lineTo(x, y);
        });
      }
    }
    spokeHoles(sh, E.spokes ?? 6, E.rimIn ?? 25.6, E.hub ?? 8.5, E.spokeW ?? 2.4, (E.spokeAngle ?? 0) * Math.PI / 180);
    add(remap(extrude(sh, 2.2, .45, 1, 8), E.R), pair(E.metal ?? 'dark', E.edge ?? 'metal'), EW);
    add(lathe([[0, 0], [8.8, 0], [8.8, 1.6], [7.4, 3], [5, 3.2], [0, 3.2]], 48), mat(E.hubMetal ?? 'polished'), scene, [EC.x, -EC.y, 7.2]);
    jewel(scene, EC.x, -EC.y, 10.3, 4.2);
  }

  // ── crosshead on its guide, lever from the escape arbor, rod to the flywheel crank ──
  let cross = null, lever = null, rod = null, fly = null, FC = null, CRANK = 0, CROSS = null, LEV = null;
  if (spec.guide) add(new THREE.CylinderGeometry(spec.guide.r ?? 2.2, spec.guide.r ?? 2.2, spec.guide.len ?? 90, 16), mat(spec.guide.metal ?? 'dark'), scene, [spec.guide.x, -(spec.guide.y ?? (BY + BH / 2)), 2]);
  if (spec.crosshead) {
    CROSS = V2(...spec.crosshead.at);
    cross = group(CROSS.x, CROSS.y, 10);
    const r = spec.crosshead.r ?? 6.6, len = spec.crosshead.len ?? 18;
    add(new THREE.CylinderGeometry(r, r, len, 32).rotateZ(Math.PI / 2), mat(spec.crosshead.metal ?? 'polished'), cross);
    for (const x of [-len / 2 + .4, len / 2 - .4]) add(new THREE.CylinderGeometry(r + .4, r + .4, 1.4, 32).rotateZ(Math.PI / 2), mat(spec.crosshead.collar ?? 'rim'), cross, [x, 0, 0]);
    add(lathe([[0, 0], [3.4, 0], [3.4, 1], [2.2, 2], [0, 2]], 24), mat('dark'), cross, [0, 0, r - 3.6]);
  }
  if (spec.lever && EC) {
    LEV = spec.lever;
    lever = group(EC.x, EC.y, 9);
    const LEN = Math.hypot(LEV.to[0] - EC.x, LEV.to[1] - EC.y), w0 = LEV.w0 ?? 5, w1 = LEV.w1 ?? 4.6, sh = new THREE.Shape();
    sh.moveTo(0, w0); sh.lineTo(LEN - 4, w1); sh.absarc(LEN - 4, 0, w1, Math.PI / 2, -Math.PI / 2, true); sh.lineTo(0, -w0); sh.absarc(0, 0, w0, -Math.PI / 2, -Math.PI * 1.5, true);
    add(extrude(sh, 2.2, .8, 2, 16), pair(LEV.metal ?? 'face', 'edge'), lever);
    add(new THREE.CylinderGeometry(3.4, 3.4, 2.4, 20).rotateX(Math.PI / 2), mat('rim'), lever, [LEN - 4, 0, -1]);
    LEV.len = LEN;
  }
  if (spec.flywheel) {
    const F = spec.flywheel; FC = V2(...F.at); CRANK = F.crank ?? 5.5;
    if (F.rod !== false) rod = add(new THREE.CylinderGeometry(F.rodR ?? 3, F.rodR ?? 3, 1, 20).rotateZ(Math.PI / 2).translate(.5, 0, 0), mat(F.rodMetal ?? 'polished'), scene, [0, 0, 12]);
    fly = group(FC.x, FC.y, 4);
    const N = F.knurl ?? 84, sh = new THREE.Shape(), Ro = F.R, Ri = F.R - (F.toothDepth ?? 1.9), s = TAU / N;
    for (let i = 0; i < N; i++) [[Ri, 0], [Ro, .3], [Ro, .55], [Ri, .85]].forEach(([r, f], k) => { const x = r * Math.cos((i + f) * s), y = r * Math.sin((i + f) * s); if (!i && !k) sh.moveTo(x, y); else sh.lineTo(x, y); });
    sh.closePath(); sh.holes.push(hole(F.R - 7.5));
    add(extrude(sh, 3.2, .35, 1, 4), mat(F.rimMetal ?? 'dark'), fly);
    const fr = F.R - 4;
    add(lathe([[fr - 3.5, 0], [fr, 0], [fr, 3.6], [fr - 1.5, 4.6], [fr - 3.5, 4.8]], 128), mat(F.faceEdge ?? 'face'), fly, [0, 0, .2]);
    const faceMat = new THREE.MeshStandardMaterial({color: P[F.faceMetal ?? 'face'] ?? F.faceMetal, metalness: 1, roughness: .3, roughnessMap: T.circR, normalMap: T.circN, normalScale: V2(.6, .6)});
    if (F.spokes) {
      // A spoked wheel: rim and arms instead of a solid face.
      const ws = new THREE.Shape(); ws.absarc(0, 0, fr - .5, 0, TAU, false);
      spokeHoles(ws, F.spokes, fr - 4.5, F.hubR ?? 7, F.spokeW ?? 3.4, (F.spokeAngle ?? 0) * Math.PI / 180);
      add(remap(extrude(ws, 2.4, .5, 2, 64), fr), [faceMat, mat(F.faceEdge ?? 'face')], fly, [0, 0, 3]);
    } else add(remap(new THREE.CircleGeometry(fr - 1.3, 128), fr), faceMat, fly, [0, 0, 5]);
    add(lathe([[0, 0], [9, 0], [9, 2], [7.6, 3.2], [5, 3.8], [0, 4]], 48), mat(F.hubMetal ?? 'polished'), fly, [0, 0, 6.8]);
    add(lathe([[0, 0], [2.6, 0], [2.6, 3], [0, 3.4]], 24), mat('dark'), fly, [CRANK, 0, 9.6]);
  }

  // ── motion ──
  let balA = 0, balV = 0, forkSide = 1, forkA = 0, fw = 0, fwV = 0;
  const kicks = [];
  const W0 = TAU * 2.4, ZETA = .08;
  const sp = spring?.geo.attributes.position;
  const api = {
    pressure: 0,
    strike() {
      kicks.push({t: performance.now(), a: 1});
      forkSide = -forkSide;
      balV += (Math.abs(balV) > .5 ? Math.sign(balV) : forkSide) * 9;
      const amp = Math.hypot(balA, balV / W0); if (amp > 3.6) { balA *= 3.6 / amp; balV *= 3.6 / amp; }
    },
    carriageReturn() { kicks.push({t: performance.now(), a: 2.4}); },
    pose() { balA = .5; },
    resize(scale, dpr) { renderer.setPixelRatio(1); renderer.setSize(Math.round(BW * scale * dpr), Math.round(BH * scale * dpr), false); },
    update(dt, cols) {
      const now = performance.now();
      // Gear train and escape wheel are geared to the carriage: one tooth per character.
      if (train.length) {
        let th = -cols * TAU / train[0].N;
        train.forEach((g, i) => { if (i) th = g.phase(th); g.G.rotation.z = th; });
      }
      if (EW) EW.rotation.z = -cols * TAU / spec.escape.N;
      forkA += (forkSide * .09 - forkA) * (1 - Math.exp(-dt * 70)); if (pallet) pallet.rotation.z = forkA;
      if (bal) {
        balV += (-W0 * W0 * balA - 2 * ZETA * W0 * balV) * dt; balA += balV * dt; bal.rotation.z = balA;
        const b = spring.base, f = spring.frac, arr = sp.array;
        for (let i = 0; i < f.length; i++) {
          const a = balA * (1 - f[i]), c = Math.cos(a), s = Math.sin(a), k = 1 + .02 * balA * (1 - f[i]);
          const x = b[i * 3] * k, y = b[i * 3 + 1] * k; arr[i * 3] = x * c - y * s; arr[i * 3 + 1] = x * s + y * c;
        }
        sp.needsUpdate = true;
      }
      // Steam: a puff per strike turns the flywheel; friction brings it to rest.
      let torque = 0;
      for (let i = kicks.length - 1; i >= 0; i--) { const t = now - kicks[i].t; if (t > 90) { kicks.splice(i, 1); continue; } torque += kicks[i].a * 60 * Math.sin(Math.PI * t / 90); api.pressure = Math.min(1.25, api.pressure + kicks[i].a * .0045); }
      fwV += torque * dt; const fr = (1.8 + 2.6 * Math.abs(fwV)) * dt; fwV = Math.abs(fwV) <= fr ? 0 : fwV - Math.sign(fwV) * fr; fw += fwV * dt;
      api.pressure *= Math.exp(-dt / 1.6);
      if (fly) {
        fly.rotation.z = -fw;
        const pin = V2(FC.x + CRANK * Math.cos(-fw), -FC.y + CRANK * Math.sin(-fw));
        let cx = CROSS ? CROSS.x : FC.x - 100;
        const cy = CROSS ? CROSS.y : FC.y;
        const L = FC.x - (CROSS ? CROSS.x : FC.x - 100);
        cx = pin.x - Math.sqrt(L * L - (pin.y + cy) ** 2);
        if (cross) cross.position.x = cx;
        if (rod) rod.position.set(cx, -cy, 12); const d = V2(pin.x - cx, pin.y + cy); if (rod) { rod.scale.x = d.length(); rod.rotation.z = Math.atan2(d.y, d.x); }
        if (lever) { const le = V2(cx + (LEV.to[0] - CROSS.x) - EC.x, -(LEV.to[1] - EC.y)); lever.rotation.z = Math.atan2(le.y, le.x); }
      }
      renderer.render(scene, camera);
    },
  };
  return api;
}
