/* From scan to shape model: the process animation.

   Everything on screen is a pure function of the time T on the timeline (plus the angle the viewer dragged), so a
   chapter can be jumped to and any moment can be shown as a still.  Data: data/scene.json and the arrays it lists
   (gzip, then base64, in .txt files); positions are int16 steps of 1 / q model units. */
'use strict';
(async function () {
  const $ = s => document.querySelector(s);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp01 = x => Math.max(0, Math.min(1, x));
  const seg = (t, a, b) => clamp01((t - a) / (b - a));
  const smooth = x => x * x * (3 - 2 * x);
  const ease = t => t * t * t * (t * (t * 6 - 15) + 10);
  const lerp = (a, b, t) => a + (b - a) * t;
  const POSTER = /^#poster(-light|-dark)?$/.test(location.hash);     // the still for the thumbnail, in the viewer's or a named theme
  if (POSTER) {
    document.documentElement.classList.add('poster');
    if (location.hash.length > 7) document.documentElement.setAttribute('data-theme', location.hash.slice(8));
  }

  /* ---------------------------------------------------------------- data */
  const loadN = $('#load-n');
  let S;
  try {
    if (!('DecompressionStream' in self)) throw new Error('This browser cannot unpack the data (no DecompressionStream). A current Chrome, Edge, Firefox or Safari can.');
    S = await (await fetch('data/scene.json')).json();
  } catch (e) { loadN.textContent = 'The data could not be loaded: ' + e.message; return; }
  const TYPES = { int16: Int16Array, uint32: Uint32Array, uint8: Uint8Array };
  const names = Object.keys(S.files);
  let nDone = 0;
  async function bin(name) {
    const txt = await (await fetch('data/' + name + '.txt')).text();
    const raw = atob(txt), u8 = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) u8[i] = raw.charCodeAt(i);
    const buf = await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    if (buf.byteLength !== S.files[name].bytes) throw new Error(name + ' is incomplete');
    loadN.textContent = 'loading ' + (++nDone) + ' of ' + names.length;
    return new TYPES[S.files[name].dtype](buf);
  }
  const D = {};
  try { (await Promise.all(names.map(bin))).forEach((a, i) => { D[names[i]] = a; }); }
  catch (e) { loadN.textContent = 'The data could not be loaded: ' + e.message; return; }
  $('#load').classList.add('gone');

  const Q = S.files.t_rest.q, NV = S.template.n_vertices, NJ = S.template.joints.length;
  const jix = {}; S.template.joints.forEach((n, i) => { jix[n] = i; });
  const parents = S.template.parents;
  const HERO = S.heroes, DEMO = S.demos, MAP = S.map;
  const fmt = n => n.toLocaleString('en-US');
  const SHARE = (MAP.share_model * 100).toFixed(1);

  /* ---------------------------------------------------------------- chapters */
  /* 'Distil', its first part, in seconds into the chapter: the pose is undone where the two ants stand (U0..U1); then
     they move into one place and both blend into the average ant at the same time (M0..M1), so that they arrive as
     the same mesh; only then one of the two is taken away. */
  const U0 = 0.3, U1 = 2.5, M0 = 2.6, M1 = 5.1;
  const WIDER = 0.30, APART = 0.12;   // unposed, the two ants are shown this much smaller and stand this much further apart
  const PARADE = '../morph-parade/';   // the page 'Ant morph parade': every ant of both collections, set by set
  const CH = [
    { id: 'sources', nav: 'Sources', t: 7, h: 'Two kinds of ant',
      p: `A micro-CT scan from the AntScan collection and a hand-built model by the artist tunosemi. Both are bare surfaces: no joints, no parts, each in its own pose.`,
      steps: [[0, `${MAP.n_antscan} scans`], [0, `${MAP.n_tunosemi} artist models`]] },
    { id: 'trace', nav: 'Trace', t: 9.5, h: 'Find the skeleton',
      p: `A centre line is traced through every leg, antenna and mandible, from the body out to the tip. The joints of the rig are then placed along these lines and along the body.`,
      steps: [[0, 'look through the surface'], [1.2, 'trace each limb'], [5.6, 'place the joints']] },
    { id: 'segment', nav: 'Segment', t: 7.5, h: 'Name every part',
      p: `The surface is split into body parts: head, mesosoma, waist, gaster, and each segment of each limb. Patches that cannot be placed stay grey.`,
      steps: [[0.8, 'label the surface']] },
    { id: 'register', nav: 'Register', t: 12.5, h: 'One mesh for every ant',
      p: `A template ant of ${fmt(NV)} points is posed by the joints, then drawn onto the surface part by part. Spines, claws and sculpture become part of the same mesh.`,
      steps: [[0.2, 'the template'], [1.4, 'pose it by the joints'], [5.4, 'draw it onto the surface']] },
    { id: 'distil', nav: 'Distil', t: 15, h: 'Fold them into one space',
      p: `With the pose undone and the two sides made symmetric, all ${MAP.n} ants are the same mesh in the same pose. The main directions in which they differ span the shape space: ${MAP.k90} of them hold 90 % of the variation, ${MAP.k_model} hold ${SHARE} %.`,
      steps: [[U0, 'undo the pose'], [M0, 'the average ant'], [5.6, 'component 1'], [9.6, 'component 2']] },
    { id: 'drive', nav: 'Drive', t: HERO.length * 5.6, h: 'One model, many ants',
      p: `The model keeps one rig, so a single walk cycle carries it from species to species. Each ant appears first as the model’s ${MAP.k_model} components describe it, then with the detail its registration measured on top: closer to the specimen, but not part of the compressed model.`,
      steps: [], more: { text: `Ant morph parade: all ${MAP.n} ants, one by one`, href: PARADE } },
  ];
  let acc = 0; for (const c of CH) { c.t0 = acc; acc += c.t; }
  const TOTAL = acc;
  const locate = T => { let i = CH.length - 1; while (i > 0 && T < CH[i].t0) i--; return { ci: i, u: T - CH[i].t0, c: CH[i] }; };
  /* one ant of the last chapter, in seconds: as the model's components describe it (0..D0), its registered detail
     blends in (D0..D1) and stays (..HOLD), then the morph to the next ant as the components describe that one (..STEP) */
  const D0 = 1.5, D1 = 2.5, HOLD = 4.1, STEP = 5.6;
  // the reach of each walking model in the camera plane, from a sample of its vertices, so that the frame can be
  // widened for long-legged ants (they reached up into their own name before)
  function heroSample(h) {
    if (h.samp) return h.samp;
    const a = D[h.tag], n = Math.floor(a.length / 3), stepV = Math.max(1, Math.floor(n / 1800)), o = [];
    for (let i = 0; i < n; i += stepV) o.push(a[3 * i] / Q + modelOff[0], a[3 * i + 1] / Q + modelOff[1], a[3 * i + 2] / Q - h.floor);
    return (h.samp = new Float32Array(o));
  }
  const reachOut = [0, 0];
  function heroReach(h, az, elv, tz, turn) {   // largest |right|, |up| of the model about the frame's target
    const p = heroSample(h), ce = Math.cos(elv), se = Math.sin(elv), ca = Math.cos(az), sa = Math.sin(az), ct = Math.cos(turn), st = Math.sin(turn);
    let mr = 0, mu = 0;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i] * ct - p[i + 1] * st, y = p[i] * st + p[i + 1] * ct, z = p[i + 2] - tz;
      const r = Math.abs(-sa * x + ca * y), up = Math.abs(-se * (ca * x + sa * y) + ce * z);
      if (r > mr) mr = r; if (up > mu) mu = up;
    }
    reachOut[0] = mr; reachOut[1] = mu; return reachOut;
  }

  /* ---------------------------------------------------------------- renderer, shaders */
  const canvas = $('#gl'), stage = $('#stage');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: POSTER });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const FOV = 24;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80);
  camera.up.set(0, 0, 1);

  const VS = `
    attribute vec3 posB;
    #ifdef PAINT
    attribute vec3 paint; varying vec3 vPaint;
    #endif
    #ifdef SKIN
    attribute vec4 aJ; attribute vec4 aW; uniform vec4 uBone[${NJ * 3}];
    #endif
    uniform float uQ, uMix; uniform vec3 uOffA, uOffB;
    varying vec3 vView; varying vec3 vLocal;
    void main() {
      vec3 p = mix(position * uQ + uOffA, posB * uQ + uOffB, uMix);
      vLocal = p;
      #ifdef SKIN
      vec4 q = vec4(p, 1.0); vec3 o = vec3(0.0);
      for (int k = 0; k < 4; k++) { int j = int(aJ[k] + 0.5) * 3; o += aW[k] * vec3(dot(uBone[j], q), dot(uBone[j + 1], q), dot(uBone[j + 2], q)); }
      p = o;
      #endif
      #ifdef PAINT
      vPaint = paint;
      #endif
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      vView = mv.xyz;
      gl_Position = projectionMatrix * mv;
    }`;
  const FS = `
    uniform vec3 uBase; uniform float uPaint, uSweep, uXray, uAlpha, uGloss, uMetal; uniform vec2 uClip;
    varying vec3 vView; varying vec3 vLocal;
    #ifdef PAINT
    varying vec3 vPaint;
    #endif
    vec3 lin(vec3 c) { return pow(c, vec3(2.2)); }
    void main() {
      if (vLocal.x < uClip.x || vLocal.x > uClip.y) discard;
      vec3 n = normalize(cross(dFdx(vView), dFdy(vView)));
      vec3 v = normalize(-vView);
      if (dot(n, v) < 0.0) n = -n;
      vec3 base = lin(uBase);
      #ifdef PAINT
      base = mix(base, lin(vPaint), smoothstep(uSweep - 0.03, uSweep + 0.03, vLocal.x) * uPaint);
      #endif
      vec3 L1 = normalize(vec3(-0.45, 0.75, 0.6)), L2 = normalize(vec3(0.7, 0.1, 0.5));
      float d1 = max(dot(n, L1), 0.0), d2 = max(dot(n, L2), 0.0);
      vec3 col = base * (0.30 + 0.25 * (0.5 + 0.5 * n.y) + 0.85 * d1 + 0.22 * d2);
      float sp = pow(max(dot(n, normalize(L1 + v)), 0.0), 60.0) * uGloss;
      float fr = pow(1.0 - max(dot(n, v), 0.0), 3.0);
      col += vec3(1.0, 0.95, 0.85) * sp + base * fr * 0.9 * uGloss + vec3(0.9, 0.8, 0.6) * fr * 0.10 * uGloss;
      if (uMetal > 0.5) {   // grey metal: what the surface mirrors is light from above and dark from below, with cool highlights
        vec3 r = reflect(-v, n);
        float sky = smoothstep(-0.4, 0.8, r.y), sp2 = pow(max(dot(n, normalize(L2 + v)), 0.0), 36.0);
        col = base * (0.20 + 0.55 * d1 + 0.15 * d2 + 0.85 * sky)
          + vec3(0.93, 0.96, 1.0) * ((1.1 * sp + 0.30 * sp2) * uGloss + 0.22 * smoothstep(0.6, 0.95, r.y))
          + base * fr * 0.7 + vec3(0.75, 0.82, 0.95) * fr * 0.14;
      }
      float a = uAlpha * mix(1.0, 0.24 + 0.74 * fr, uXray);
      gl_FragColor = vec4(pow(col, vec3(1.0 / 2.2)), a);
    }`;
  function antMaterial(o) {
    const defines = {};
    if (o.paint) defines.PAINT = 1;
    if (o.skin) defines.SKIN = 1;
    const u = {
      uQ: { value: 1 / Q }, uMix: { value: 0 }, uOffA: { value: new THREE.Vector3() }, uOffB: { value: new THREE.Vector3() },
      uBase: { value: new THREE.Color(o.base) }, uPaint: { value: 0 }, uSweep: { value: 9 }, uXray: { value: 0 }, uAlpha: { value: 1 },
      uGloss: { value: o.gloss }, uMetal: { value: o.metal ? 1 : 0 }, uClip: { value: new THREE.Vector2(-99, 99) },
    };
    if (o.skin) u.uBone = { value: new Float32Array(NJ * 12) };
    return new THREE.ShaderMaterial({ defines, uniforms: u, vertexShader: VS, fragmentShader: FS, extensions: { derivatives: true } });
  }
  function setBlend(mat) {   // an x-ray or fading surface is blended; an opaque one writes depth
    const u = mat.uniforms, see = u.uXray.value > 0.002 || u.uAlpha.value < 0.998;
    mat.transparent = see; mat.depthWrite = u.uXray.value < 0.5;
  }
  const STEEL = '#6b727c', SCAN = '#a9adb3';   // the common mesh is grey metal (it was chitin brown, '#7a4a22', until 2026-12-21)

  const attrs = {};
  const A16 = name => attrs[name] || (attrs[name] = new THREE.BufferAttribute(D[name], 3));
  const tIndex = new THREE.BufferAttribute(D.t_faces, 1);
  const tJ = new THREE.BufferAttribute(D.t_skinj, 4), tW = new THREE.BufferAttribute(D.t_skinw, 4, true);
  function bounds(a) {   // int16 (n,3) -> min, max in model units
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < a.length; i += 3) for (let k = 0; k < 3; k++) { const v = a[i + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
    return { lo: lo.map(v => v / Q), hi: hi.map(v => v / Q) };
  }
  function setState(mesh, a, b) {
    const g = mesh.geometry;
    if (g.attributes.position !== A16(a)) g.setAttribute('position', A16(a));
    if (g.attributes.posB !== A16(b)) g.setAttribute('posB', A16(b));
  }

  /* soft shadow under an ant */
  const shadowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, 'rgba(0,0,0,.30)'); g.addColorStop(0.5, 'rgba(0,0,0,.10)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  function shadow(w, h) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    m.renderOrder = -1; return m;
  }

  /* ---------------------------------------------------------------- the two source ants */
  const codeRGB = S.code_colors;
  const mB = bounds(D.m_mean), modelOff = [-(mB.lo[0] + mB.hi[0]) / 2, -(mB.lo[1] + mB.hi[1]) / 2];
  const tB = bounds(D.t_rest);
  const ORDER = ['T', 'L1', 'R1', 'L2', 'R2', 'L3', 'R3', 'AL', 'AR', 'ML', 'MR'];
  const shown = S.template.joints.map(n => !n.startsWith('w_'));
  const jointColor = S.template.joints.map((n, j) => new THREE.Color(codeRGB[j * 3] / 255, codeRGB[j * 3 + 1] / 255, codeRGB[j * 3 + 2] / 255));
  const traceMat = new THREE.MeshBasicMaterial({ color: 0x17181c, depthTest: false, transparent: true });
  const boneMat = new THREE.MeshBasicMaterial({ color: 0x17181c, depthTest: false, transparent: true });
  const demos = DEMO.map((d, i) => {
    const G = new THREE.Group(); scene.add(G);
    // scan surface, painted by body part
    const code = D[d.tag + '_code'], paint = new Uint8Array(code.length * 3);
    for (let v = 0; v < code.length; v++) { const c = code[v] * 3; paint[v * 3] = codeRGB[c]; paint[v * 3 + 1] = codeRGB[c + 1]; paint[v * 3 + 2] = codeRGB[c + 2]; }
    const sg = new THREE.BufferGeometry();
    sg.setIndex(new THREE.BufferAttribute(D[d.tag + '_envf'], 1));
    sg.setAttribute('position', A16(d.tag + '_env')); sg.setAttribute('posB', A16(d.tag + '_env'));
    sg.setAttribute('paint', new THREE.BufferAttribute(paint, 3, true));
    const scan = new THREE.Mesh(sg, antMaterial({ paint: true, base: SCAN, gloss: 0.25 })); scan.frustumCulled = false; G.add(scan);
    // template
    const tg = new THREE.BufferGeometry(); tg.setIndex(tIndex);
    const tmpl = new THREE.Mesh(tg, antMaterial({ base: STEEL, gloss: 1, metal: true })); tmpl.frustumCulled = false; G.add(tmpl);
    setState(tmpl, 't_rest', d.tag + '_prior');
    const rB = bounds(D[d.tag + '_rest']);
    const top = d.floor + d.extent[2];
    const offRest = new THREE.Vector3(modelOff[0], modelOff[1], d.floor - rB.lo[2]);
    const offMean = new THREE.Vector3(modelOff[0], modelOff[1], d.floor - MAP.mean_floor);   // the average ant, standing on the same floor
    const offLift = new THREE.Vector3(-(tB.lo[0] + tB.hi[0]) / 2, -(tB.lo[1] + tB.hi[1]) / 2, top + 0.12 - tB.lo[2]);
    // traces
    const traces = [];
    for (const key of ORDER) {
      const t = d.traces.find(x => x.key === key); if (!t) continue;
      const pts = []; for (let k = 0; k < t.pts.length; k += 3) pts.push(new THREE.Vector3(t.pts[k], t.pts[k + 1], t.pts[k + 2]));
      const SEGS = 72, RAD = 6;
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), SEGS, key === 'T' ? 0.0075 : 0.0055, RAD, false), traceMat);
      m.renderOrder = 5; m.frustumCulled = false; m.userData = { n: SEGS, per: RAD * 6 }; G.add(m); traces.push(m);
    }
    // joints and bones
    const J = d.joints, ids = [], meas = j => shown[j] && d.part_code[j] <= 2;   // joints of parts the registration measured
    for (let j = 0; j < NJ; j++) if (meas(j)) ids.push(j);
    const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshBasicMaterial({ depthTest: false, transparent: true }), ids.length);
    const rims = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), boneMat, ids.length);
    ids.forEach((j, k) => dots.setColorAt(k, jointColor[j]));
    const links = ids.filter(j => parents[j] >= 0 && meas(parents[j]));
    const bones = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6, 1, true), boneMat, links.length);
    rims.renderOrder = 6; bones.renderOrder = 6; dots.renderOrder = 7;
    for (const o of [dots, rims, bones]) { o.frustumCulled = false; G.add(o); }
    const sh = shadow(2.5, 2.0); sh.position.z = d.floor + 0.003; G.add(sh);
    const xr = [-(d.extent[0] / 2), d.extent[0] / 2];
    return { d, i, G, scan, tmpl, traces, dots, rims, bones, ids, links, J, sh, top, offRest, offMean, offLift, xr, angle0: i ? 2.4 : 0.5 };
  });
  const M4 = new THREE.Matrix4(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3(), QT = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  function poseSkeleton(o, grow, xlo, xhi) {   // grow(j) in 0..1: size of joint j; joints outside [xlo, xhi] are hidden
    const J = o.J, r = 0.013;
    o.ids.forEach((j, k) => {
      const x = J[j * 3], g = (x < xlo || x > xhi) ? 0 : grow(j), s = g <= 0 ? 0 : r * (g < 1 ? 1 + 0.6 * Math.sin(g * Math.PI) * (1 - g) + (g - 1) : 1);
      M4.makeScale(s * 0.72, s * 0.72, s * 0.72).setPosition(x, J[j * 3 + 1], J[j * 3 + 2]); o.dots.setMatrixAt(k, M4);
      M4.makeScale(s, s, s).setPosition(x, J[j * 3 + 1], J[j * 3 + 2]); o.rims.setMatrixAt(k, M4);
    });
    o.links.forEach((j, k) => {
      const p = parents[j];
      V1.set(J[p * 3], J[p * 3 + 1], J[p * 3 + 2]); V2.set(J[j * 3], J[j * 3 + 1], J[j * 3 + 2]);
      const g = (V1.x < xlo || V1.x > xhi || V2.x < xlo || V2.x > xhi) ? 0 : Math.min(grow(j), grow(p)), len = V1.distanceTo(V2);
      V3.subVectors(V2, V1).normalize(); QT.setFromUnitVectors(UP, V3);
      M4.compose(V1.clone().lerp(V2, 0.5), QT, new THREE.Vector3(0.0036 * g, len * g, 0.0036 * g)); o.bones.setMatrixAt(k, M4);
    });
    o.dots.instanceMatrix.needsUpdate = o.rims.instanceMatrix.needsUpdate = o.bones.instanceMatrix.needsUpdate = true;
  }

  /* ---------------------------------------------------------------- the model */
  const MG = new THREE.Group(); scene.add(MG);
  const mg = new THREE.BufferGeometry(); mg.setIndex(tIndex); mg.setAttribute('aJ', tJ); mg.setAttribute('aW', tW);
  const model = new THREE.Mesh(mg, antMaterial({ skin: true, base: STEEL, gloss: 1, metal: true })); model.frustumCulled = false; MG.add(model);
  const SIG = 2.2;   // the component sweeps reach this many standard deviations
  for (let k = 0; k < Math.min(2, MAP.components); k++) {
    const a = new Int16Array(NV * 3), m = D.m_mean, dr = D.m_dirs, o = k * NV * 3;
    for (let i = 0; i < NV * 3; i++) a[i] = Math.max(-32767, Math.min(32767, Math.round(m[i] + SIG * dr[o + i])));
    D['m_plus' + k] = a;
  }
  setState(model, 'm_mean', 'm_mean');
  const msh = shadow(2.6, 2.1); msh.position.z = 0.003; MG.add(msh);
  // the ground the model walks on: dots that move backwards
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uOff: { value: 0 }, uA: { value: 0 }, uInk: { value: new THREE.Color(0x17181c) } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uOff, uA; uniform vec3 uInk; varying vec2 vP;
      void main(){ vec2 g = vec2(vP.x + uOff, vP.y) / 0.17; vec2 f = fract(g) - 0.5; float d = length(f);
        float a = (1.0 - smoothstep(0.045, 0.075, d)) * (1.0 - smoothstep(1.2, 3.2, length(vP))) * 0.34 * uA; gl_FragColor = vec4(uInk, a); }`,
  }));
  ground.renderOrder = -2; MG.add(ground);

  /* The walk, on the rest joints J of the current shape -> one 3x4 matrix per joint. The same walk as in the ant morph
     parade: an alternating tripod with planted feet. During stance (DUTY of the cycle) a foot stays where it is on the
     floor, so under the body it moves straight back at the speed of the floor; during swing it peels off heel first,
     comes forward and lands tip first. Each leg is solved backwards from that foot with the joints an ant's leg has:
     the coxa turns the whole leg about the body's upright axis, and the base of the femur, the knee and the
     tibia-tarsus joint are hinges that bend in one plane about one fixed axis. In the front and hind legs the joint in
     the middle of the tarsus is free, and the far half of the tarsus keeps its direction on the floor. A middle leg
     sweeps sideways like a door: its whole tarsus stays in the plane of the leg, the leg turns on its claws, and it
     steps about its hip, as far forward as the front leg leaves room (after high-speed film of walking Cataglyphis
     fortis, side and top view). So the front legs pull, the hind legs push and all of them give way to the body's own
     small movements. Stride, lift and speed follow the ant's own leg lengths; amount 0 is the rest pose exactly.
     walkPose returns the speed of the floor that goes with the stride. */
  const Jc = new Float32Array(NJ * 3), Rl = new Float32Array(NJ * 9), Rg = new Float32Array(NJ * 9), Jp = new Float32Array(NJ * 3);
  const ID = [1, 0, 0, 0, 1, 0, 0, 0, 1], tmpA = new Float32Array(9), tmpB = new Float32Array(9);
  function axisAngle(out, o, ax, ay, az, ang) {
    const c = Math.cos(ang), s = Math.sin(ang), t = 1 - c;
    out[o] = t * ax * ax + c; out[o + 1] = t * ax * ay - s * az; out[o + 2] = t * ax * az + s * ay;
    out[o + 3] = t * ax * ay + s * az; out[o + 4] = t * ay * ay + c; out[o + 5] = t * ay * az - s * ax;
    out[o + 6] = t * ax * az - s * ay; out[o + 7] = t * ay * az + s * ax; out[o + 8] = t * az * az + c;
  }
  function mul3(a, ao, b, bo, out, oo) {
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out[oo + r * 3 + c] = a[ao + r * 3] * b[bo + c] + a[ao + r * 3 + 1] * b[bo + 3 + c] + a[ao + r * 3 + 2] * b[bo + 6 + c];
  }
  const WALK_HZ = 1.25, DUTY = 0.62, MAND_OPEN = 0.15;
  const ROOT = parents.findIndex(pj => pj < 0);
  const LEGS = [];
  for (const side of ['r', 'l']) for (const k of [1, 2, 3]) {
    const n = seg => jix['l_' + k + '_' + seg + '_' + side];
    LEGS.push({
      co: n('co'), tr: n('tr'), fe: n('fe'), ti: n('ti'), ta: n('ta'), pt: n('pt'),
      ph: (((k % 2 === 1) === (side === 'r')) ? 0 : 0.5) + [0.05, 0.025, 0][k - 1],   // two tripods; in each the front foot lands first
      pref: [-0.12, null, 0.08][k - 1],  // where the step is centred, in strides from the rest position (front legs reach less far forward)
      fwd: 0.05,                         // a middle leg steps about its hip instead: centred this far ahead of it, in units of the foot's distance out to the side,
      room: 0.10,                        // as far as that leaves this much room to the front leg, in leg lengths,
      near: 0.85,                        // or, where the legs are nearer than that anyway, this share of their distance about the rest position
      claw: k === 2,                     // a middle leg keeps its whole tarsus in the plane of the leg and turns on its claws
      lift: [0.17, 0.14, 0.13][k - 1],   // how high the tibia-tarsus joint swings, in leg lengths
      l1: 0, l2: 0, lo: 0, hi: 0, lev: 0, cl: 0, ext: 0, mid: 0, want: 0, f: 1
    });
  }
  const ANT = [{ a1: jix.an_1_r, a2: jix.an_2_r, a3: jix.an_3_r, sgn: 1, ph: 0 }, { a1: jix.an_1_l, a2: jix.an_2_l, a3: jix.an_3_l, sgn: -1, ph: 2.6 }];
  /* the smallest distance between two straight segments: p0-p1 in a and q0-q1 in b (offsets into flat xyz arrays) */
  function segDist(a, p0, p1, b, q0, q1) {
    const ux = a[p1] - a[p0], uy = a[p1 + 1] - a[p0 + 1], uz = a[p1 + 2] - a[p0 + 2], vx = b[q1] - b[q0], vy = b[q1 + 1] - b[q0 + 1], vz = b[q1 + 2] - b[q0 + 2];
    const wx = a[p0] - b[q0], wy = a[p0 + 1] - b[q0 + 1], wz = a[p0 + 2] - b[q0 + 2];
    const A = ux * ux + uy * uy + uz * uz, E = vx * vx + vy * vy + vz * vz, F = vx * wx + vy * wy + vz * wz, C = ux * wx + uy * wy + uz * wz, B = ux * vx + uy * vy + uz * vz, den = A * E - B * B;
    let s = den > 1e-12 ? Math.max(0, Math.min(1, (B * F - C * E) / den)) : 0, t = E > 1e-12 ? (B * s + F) / E : 0;
    if (t < 0) { t = 0; s = A > 1e-12 ? Math.max(0, Math.min(1, -C / A)) : 0; } else if (t > 1) { t = 1; s = A > 1e-12 ? Math.max(0, Math.min(1, (B - C) / A)) : 0; }
    return Math.hypot(wx + s * ux - t * vx, wy + s * uy - t * vy, wz + s * uz - t * vz);
  }
  const LP = new Float32Array(15), LQ = new Float32Array(15);   // a solved leg's joints: femur base, knee, tibia-tarsus joint, mid-tarsus joint, claws
  const GSET = new Uint8Array(NJ);   // 1: the leg solver gave this joint its rotation in the model's frame
  const rootP = new Float32Array(3), m3a = new Float32Array(9), m3b = new Float32Array(9), m3c = new Float32Array(9);
  function walkPose(time, amt, out) {
    if (!(amt > 0)) {   // the rest pose: every matrix is the identity, whatever the joints are
      for (let j = 0; j < NJ; j++) for (let q = 0; q < 12; q++) out[j * 12 + q] = (q === 0 || q === 5 || q === 10) ? 1 : 0;
      return 0;
    }
    const J = Jc, cyc = time * WALK_HZ, p = cyc * 2 * Math.PI, r3 = ROOT * 3, R = Rl, ro = ROOT * 9;
    for (let j = 0; j < NJ; j++) Rl.set(ID, j * 9);
    GSET.fill(0);
    /* the ant's own measures: leg lengths, the lowest foot, and how far each foot can travel along the body */
    let Lm = 0, zmin = 1e9;
    for (const L of LEGS) {
      const tr = L.tr * 3, fe = L.fe * 3, ti = L.ti * 3;
      L.l1 = Math.hypot(J[fe] - J[tr], J[fe + 1] - J[tr + 1], J[fe + 2] - J[tr + 2]);
      L.l2 = Math.hypot(J[ti] - J[fe], J[ti + 1] - J[fe + 1], J[ti + 2] - J[fe + 2]);
      Lm += (L.l1 + L.l2) / 6; if (J[L.pt * 3 + 2] < zmin) zmin = J[L.pt * 3 + 2];
    }
    let Sb = 0.56 * Lm;   // the stride: how far a planted foot travels under the body
    for (const L of LEGS) {
      const tr = L.tr * 3, ti = L.ti * 3;
      L.lev = Math.min(J[L.pt * 3 + 2] - zmin, 0.25 * Lm);   // lower each foot to the lowest one, so that all six stand on the floor
      const reach = 0.97 * (L.l1 + L.l2), dy = J[ti + 1] - J[tr + 1], dz = J[ti + 2] - L.lev - J[tr + 2];
      const X = Math.sqrt(Math.max(1e-6, reach * reach - dy * dy - dz * dz)), dx0 = J[ti] - J[tr];
      L.lo = -X - dx0; L.hi = X - dx0;
      Sb = Math.min(Sb, 0.9 * (L.hi - L.lo));   // no leg is asked for a longer step than it can make
    }
    /* the body: it turns, rolls and nods a little about the middle of the thorax, and rises twice per cycle */
    const yaw = 0.020 * Math.sin(p + 0.6) * amt, roll = 0.016 * Math.sin(p + 2.0) * amt, pitch = 0.007 * Math.sin(2 * p + 0.9) * amt;
    axisAngle(m3a, 0, 0, 0, 1, yaw); axisAngle(m3b, 0, 0, 1, 0, pitch); mul3(m3a, 0, m3b, 0, m3c, 0);
    axisAngle(m3a, 0, 1, 0, 0, roll); mul3(m3c, 0, m3a, 0, R, ro);
    {
      const cA = jix.l_2_co_r * 3, cB = jix.l_2_co_l * 3;
      const px = (J[cA] + J[cB]) / 2, py = (J[cA + 1] + J[cB + 1]) / 2, pz = (J[cA + 2] + J[cB + 2]) / 2;
      const qx = J[r3] - px, qy = J[r3 + 1] - py, qz = J[r3 + 2] - pz;
      rootP[0] = px + R[ro] * qx + R[ro + 1] * qy + R[ro + 2] * qz;
      rootP[1] = py + R[ro + 3] * qx + R[ro + 4] * qy + R[ro + 5] * qz + 0.015 * Lm * Math.sin(p + 1.1) * amt;
      rootP[2] = pz + R[ro + 6] * qx + R[ro + 7] * qy + R[ro + 8] * qz + 0.012 * Lm * Math.sin(2 * p + 2.4) * amt;
    }
    /* One leg, solved backwards from its foot. dx, dyo, za and zt say where the foot is: how far along the body and out to
       the side the tibia-tarsus joint has gone from its rest position, and how high the joint and the tip are off the
       floor; am is the amount of the walk. The body's turn and place come as Rr (from rb) and Pr (from pb). Leaves the
       leg's joints, from the base of the femur to the claws, in LP. */
    const solve = (L, dx, dyo, za, zt, am, Rr, rb, Pr, pb) => {
      const co = L.co * 3, tr = L.tr * 3, fe = L.fe * 3, ti = L.ti * 3, pt = L.pt * 3, l1 = L.l1, l2 = L.l2;
      const outw = J[ti + 1] >= J[co + 1] ? 1 : -1;
      const ax = J[ti] + dx * am, ay = J[ti + 1] + outw * dyo * am, az = J[ti + 2] + (za - L.lev) * am;
      /* the hip */
      const hx = J[co] - J[r3], hy = J[co + 1] - J[r3 + 1], hz = J[co + 2] - J[r3 + 2];
      const Hx = Pr[pb] + Rr[rb] * hx + Rr[rb + 1] * hy + Rr[rb + 2] * hz, Hy = Pr[pb + 1] + Rr[rb + 3] * hx + Rr[rb + 4] * hy + Rr[rb + 5] * hz, Hz = Pr[pb + 2] + Rr[rb + 6] * hx + Rr[rb + 7] * hy + Rr[rb + 8] * hz;
      const gco = L.co * 9, gtr = L.tr * 9, gfe = L.fe * 9, gti = L.ti * 9, gta = L.ta * 9, ta3 = L.ta * 3;
      /* The base of the femur, the knee and the tibia-tarsus joint are hinges, and all three turn about the same axis: the
         one square to femur and tibia as they lie in the rest pose. So femur, tibia and basitarsus stay in one plane
         whatever the leg does, and only the coxa can turn that plane. (A leg that is straight in the rest pose has no such
         axis of its own; it gets the level one that lets the knee go up, and between the two cases the axis changes over
         smoothly.) */
      const fx = J[fe] - J[tr], fy = J[fe + 1] - J[tr + 1], fz = J[fe + 2] - J[tr + 2];
      const sx = J[ti] - J[fe], sy = J[ti + 1] - J[fe + 1], sz = J[ti + 2] - J[fe + 2];
      const gx = fx + sx, gy = fy + sy, gz = fz + sz, d0 = Math.hypot(gx, gy, gz) || 1e-6, gh = Math.hypot(gx, gy);
      let nx = fy * sz - fz * sy, ny = fz * sx - fx * sz, nz = fx * sy - fy * sx;
      const nl = Math.hypot(nx, ny, nz), bend = nl / (l1 * l2 || 1e-9);   // the sine of the knee's bend in the rest pose
      if (bend < 0.12) {
        let qx = 1, qy = 0;
        if (gh > 1e-6 * d0) { qx = -gy / gh; qy = gx / gh; }
        if (bend > 0.02 && qx * nx + qy * ny < 0) { qx = -qx; qy = -qy; }
        const wt = Math.max(0, Math.min(1, (bend - 0.04) / 0.08)), ws = wt * wt * (3 - 2 * wt);
        nx = ws * nx / (nl || 1) + (1 - ws) * qx; ny = ws * ny / (nl || 1) + (1 - ws) * qy; nz = ws * nz / (nl || 1);
      }
      { const q = Math.hypot(nx, ny, nz) || 1; nx /= q; ny /= q; nz /= q; }
      const fn = fx * nx + fy * ny + fz * nz;   // what of the femur lies along the axis: nothing, unless the leg is straight in the rest pose
      const fpx = fx - fn * nx, fpy = fy - fn * ny, fpz = fz - fn * nz, spx = sx + fn * nx, spy = sy + fn * ny, spz = sz + fn * nz;
      const p1 = Math.hypot(fpx, fpy, fpz) || 1e-6, p2 = Math.hypot(spx, spy, spz) || 1e-6;
      /* The tarsus. Its far half, from the joint in its middle to the claws, is the part that stands on the floor; in the
         air the tarsus tips down about the level axis square to it. The near half, the basitarsus, is one more segment of
         the leg and hangs on its hinge. A front or hind leg keeps the far half's own direction while it is planted, and the
         joint in the middle of the tarsus, the flexible one, takes up the difference. A middle leg sweeps sideways like a
         door, and there the far half hangs on a hinge of the leg's axis too: the whole tarsus stays in the plane of the
         leg, in line with the tibia as seen from above, and the leg turns on its claws. */
      const tx = J[pt] - J[ti], ty = J[pt + 1] - J[ti + 1], tl = Math.hypot(tx, ty);
      let tip = 0;
      if (tl > 1e-6) {
        tip = Math.asin(Math.max(-0.85, Math.min(0.85, (za - zt) * am / Math.max(tl, 0.05 * Lm))));
        axisAngle(Rg, gta, -ty / tl, tx / tl, 0, tip);
      } else Rg.set(ID, gta);
      const bsx = J[ta3] - J[ti], bsy = J[ta3 + 1] - J[ti + 1], bsz = J[ta3 + 2] - J[ti + 2];   // the basitarsus in the rest pose
      const dsx = J[pt] - J[ta3], dsy = J[pt + 1] - J[ta3 + 1], dsz = J[pt + 2] - J[ta3 + 2];   // the far half of the tarsus in the rest pose
      let mx = ax + Rg[gta] * bsx + Rg[gta + 1] * bsy + Rg[gta + 2] * bsz, my = ay + Rg[gta + 3] * bsx + Rg[gta + 4] * bsy + Rg[gta + 5] * bsz, mz = az + Rg[gta + 6] * bsx + Rg[gta + 7] * bsy + Rg[gta + 8] * bsz;   // where the mid-tarsus joint has to be
      const c3 = bsx * nx + bsy * ny + bsz * nz;   // how far the mid-tarsus joint stands off the plane of the leg (hardly at all)
      const c4 = dsx * nx + dsy * ny + dsz * nz;   // and the claws off the mid-tarsus joint
      /* the point that the coxa has to bring to its place beside the plane: that joint, or for a middle leg the claws */
      let kx = mx, ky = my, kz = mz, cA = c3, rfx = J[ta3] - J[co], rfy = J[ta3 + 1] - J[co + 1];
      if (L.claw) {
        kx += Rg[gta] * dsx + Rg[gta + 1] * dsy + Rg[gta + 2] * dsz; ky += Rg[gta + 3] * dsx + Rg[gta + 4] * dsy + Rg[gta + 5] * dsz; kz += Rg[gta + 6] * dsx + Rg[gta + 7] * dsy + Rg[gta + 8] * dsz;
        cA += c4; rfx = J[pt] - J[co]; rfy = J[pt + 1] - J[co + 1];
      }
      /* the coxa turns about the body's upright axis, and by just as much as brings that point into its place */
      const ex = J[tr] - J[co], ey = J[tr + 1] - J[co + 1], ez = J[tr + 2] - J[co + 2];
      const vx = kx - Hx, vy = ky - Hy, vz = kz - Hz;
      const bx = Rr[rb] * vx + Rr[rb + 3] * vy + Rr[rb + 6] * vz, by = Rr[rb + 1] * vx + Rr[rb + 4] * vy + Rr[rb + 7] * vz, bz = Rr[rb + 2] * vx + Rr[rb + 5] * vy + Rr[rb + 8] * vz;
      let psi = Math.atan2(by, bx) - Math.atan2(rfy, rfx);   // a first guess: as far as the foot has gone round the hip
      psi -= 2 * Math.PI * Math.round(psi / (2 * Math.PI));
      const cP = bx * nx + by * ny, cQ = by * nx - bx * ny, cH = Math.hypot(cP, cQ);
      L.cl = 0;   // 1: the foot was out of this leg's reach, and the leg came as near as it could
      if (cH > 1e-9) {
        const q = (nx * ex + ny * ey + nz * ez + cA - bz * nz) / cH, cB = Math.atan2(cQ, cP), dl = Math.acos(Math.max(-1, Math.min(1, q)));
        if (q > 1 || q < -1) L.cl = 1;
        let e1 = cB + dl - psi, e2 = cB - dl - psi;   // two turns do it; the nearer one is the leg's own side
        e1 -= 2 * Math.PI * Math.round(e1 / (2 * Math.PI)); e2 -= 2 * Math.PI * Math.round(e2 / (2 * Math.PI));
        psi += Math.abs(e1) <= Math.abs(e2) ? e1 : e2;
      } else L.cl = 1;
      axisAngle(m3a, 0, 0, 0, 1, psi); mul3(Rr, rb, m3a, 0, Rg, gco);
      const Nx = Rg[gco] * nx + Rg[gco + 1] * ny + Rg[gco + 2] * nz, Ny = Rg[gco + 3] * nx + Rg[gco + 4] * ny + Rg[gco + 5] * nz, Nz = Rg[gco + 6] * nx + Rg[gco + 7] * ny + Rg[gco + 8] * nz;
      const Tx = Hx + Rg[gco] * ex + Rg[gco + 1] * ey + Rg[gco + 2] * ez, Ty = Hy + Rg[gco + 3] * ex + Rg[gco + 4] * ey + Rg[gco + 5] * ez, Tz = Hz + Rg[gco + 6] * ex + Rg[gco + 7] * ey + Rg[gco + 8] * ez;
      if (L.claw) {   // the far half of the tarsus keeps its slope and tips down on its hinge; the mid-tarsus joint follows from the claws
        const upd = (nx * (dsy - c4 * ny) - ny * (dsx - c4 * nx)) / (0.25 * (Math.hypot(dsx - c4 * nx, dsy - c4 * ny, dsz - c4 * nz) || 1e-6));
        axisAngle(m3a, 0, Nx, Ny, Nz, -Math.max(-1, Math.min(1, upd)) * tip); mul3(m3a, 0, Rg, gco, Rg, gta);
        mx = kx - (Rg[gta] * dsx + Rg[gta + 1] * dsy + Rg[gta + 2] * dsz); my = ky - (Rg[gta + 3] * dsx + Rg[gta + 4] * dsy + Rg[gta + 5] * dsz); mz = kz - (Rg[gta + 6] * dsx + Rg[gta + 7] * dsy + Rg[gta + 8] * dsz);
      }
      /* the basitarsus keeps the slope it has in the rest pose, and tips down on its hinge with the rest of the tarsus;
         the tibia-tarsus joint lies at its upper end */
      const up = (nx * (bsy - c3 * ny) - ny * (bsx - c3 * nx)) / (0.25 * (Math.hypot(bsx - c3 * nx, bsy - c3 * ny, bsz - c3 * nz) || 1e-6));
      axisAngle(m3a, 0, Nx, Ny, Nz, -Math.max(-1, Math.min(1, up)) * tip); mul3(m3a, 0, Rg, gco, Rg, gti);
      const ix = mx - (Rg[gti] * bsx + Rg[gti + 1] * bsy + Rg[gti + 2] * bsz), iy = my - (Rg[gti + 3] * bsx + Rg[gti + 4] * bsy + Rg[gti + 5] * bsz), iz = mz - (Rg[gti + 6] * bsx + Rg[gti + 7] * bsy + Rg[gti + 8] * bsz);
      /* femur and tibia: in the plane the knee lies where the two lengths meet, on the side where it is in the rest pose */
      let ux = ix - Tx, uy = iy - Ty, uz = iz - Tz;
      const un = ux * Nx + uy * Ny + uz * Nz; ux -= un * Nx; uy -= un * Ny; uz -= un * Nz;
      let d = Math.hypot(ux, uy, uz) || 1e-6; ux /= d; uy /= d; uz /= d;
      L.ext = d / (p1 + p2);   // how far the leg is stretched: 1 = straight
      const dc = Math.max(Math.min(d, Math.max(0.985 * (p1 + p2), d0)), Math.abs(p1 - p2) * 1.05 + 1e-4);
      if (Math.abs(dc - d) > 1e-5 * d0) L.cl = 1;
      d = dc;
      const ka = (p1 * p1 - p2 * p2 + d * d) / (2 * d), kh = Math.sqrt(Math.max(0, p1 * p1 - ka * ka));
      const wx = uy * Nz - uz * Ny, wy = uz * Nx - ux * Nz, wz = ux * Ny - uy * Nx;
      const Kx = ux * ka + wx * kh, Ky = uy * ka + wy * kh, Kz = uz * ka + wz * kh;   // the knee, measured from the femur's base
      const Bx = ux * d - Kx, By = uy * d - Ky, Bz = uz * d - Kz;                     // the tibia, from the knee to the joint
      /* each hinge turns about the axis by the angle that lays its segment along that line */
      let cx = Rg[gco] * fpx + Rg[gco + 1] * fpy + Rg[gco + 2] * fpz, cy = Rg[gco + 3] * fpx + Rg[gco + 4] * fpy + Rg[gco + 5] * fpz, cz = Rg[gco + 6] * fpx + Rg[gco + 7] * fpy + Rg[gco + 8] * fpz;
      axisAngle(m3a, 0, Nx, Ny, Nz, Math.atan2(Nx * (cy * Kz - cz * Ky) + Ny * (cz * Kx - cx * Kz) + Nz * (cx * Ky - cy * Kx), cx * Kx + cy * Ky + cz * Kz));
      mul3(m3a, 0, Rg, gco, Rg, gtr);
      cx = Rg[gtr] * spx + Rg[gtr + 1] * spy + Rg[gtr + 2] * spz; cy = Rg[gtr + 3] * spx + Rg[gtr + 4] * spy + Rg[gtr + 5] * spz; cz = Rg[gtr + 6] * spx + Rg[gtr + 7] * spy + Rg[gtr + 8] * spz;
      axisAngle(m3a, 0, Nx, Ny, Nz, Math.atan2(Nx * (cy * Bz - cz * By) + Ny * (cz * Bx - cx * Bz) + Nz * (cx * By - cy * Bx), cx * Bx + cy * By + cz * Bz));
      mul3(m3a, 0, Rg, gtr, Rg, gfe);
      GSET[L.co] = GSET[L.tr] = GSET[L.fe] = GSET[L.ti] = GSET[L.ta] = 1;
      LP[0] = Tx; LP[1] = Ty; LP[2] = Tz; LP[3] = Tx + Kx; LP[4] = Ty + Ky; LP[5] = Tz + Kz; LP[6] = ix; LP[7] = iy; LP[8] = iz; LP[9] = mx; LP[10] = my; LP[11] = mz;
      LP[12] = mx + Rg[gta] * dsx + Rg[gta + 1] * dsy + Rg[gta + 2] * dsz; LP[13] = my + Rg[gta + 3] * dsx + Rg[gta + 4] * dsy + Rg[gta + 5] * dsz; LP[14] = mz + Rg[gta + 6] * dsx + Rg[gta + 7] * dsy + Rg[gta + 8] * dsz;
    };
    if (amt > 0) {
      /* Where each step is centred. A front or hind leg steps about the rest position of its foot. A middle leg would
         step about its hip, as a walking ant's does, but the front leg of its side stands in the way: when the middle
         foot lands, the front foot is at the end of its stance just ahead of it. So the two legs are solved once as they
         stand at those two ends, without the body's own movements, and the middle step is moved back from the hip
         towards the rest position, if it has to be, until the legs keep their distance; where they are nearer than that
         even about the rest position, until they keep most of the distance they have there. Both middle legs then take
         the same step, the one the tighter side allows: the legs of a scanned ant are not quite the same on both sides,
         its walk should be. */
      for (const L of LEGS) {
        const mg = 0.03 * (L.hi - L.lo), lo = L.lo + 0.5 * Sb + mg, hi = L.hi - 0.5 * Sb - mg;
        L.mid = Math.max(lo, Math.min(hi, L.pref === null ? 0 : L.pref * Sb));
        L.want = L.pref === null ? Math.max(lo, Math.min(hi, J[L.co * 3] + L.fwd * Math.abs(J[L.pt * 3 + 1] - J[L.co * 3 + 1]) - J[L.pt * 3])) : L.mid;
      }
      for (const o of [0, 3]) {   // LEGS: right 1 2 3, left 1 2 3
        const F = LEGS[o], M = LEGS[o + 1];
        M.f = 1;
        if (!(M.want > M.mid)) continue;
        solve(F, F.mid - 0.5 * Sb, 0, 0, 0, 1, ID, 0, J, r3); LQ.set(LP);
        const gap = f => {   // the distance between the two legs with the middle step f of the way from the rest position to the hip
          solve(M, M.mid + f * (M.want - M.mid) + 0.5 * Sb, 0, 0, 0, 1, ID, 0, J, r3);
          let d = 1e9;
          for (let i = 0; i < 12; i += 3) for (let j = 0; j < 12; j += 3) d = Math.min(d, segDist(LP, i, i + 3, LQ, j, j + 3));
          return d;
        };
        const need = Math.min(M.room * Lm, M.near * gap(0));
        let a = 0, b = 0;   // going forward from the rest position: the first place where the legs come too near
        for (let i = 1; i <= 8 && b === 0; i++) { if (gap(i / 8) >= need) a = i / 8; else b = i / 8; }
        if (b === 0) continue;
        for (let it = 0; it < 11; it++) { const f = 0.5 * (a + b); if (gap(f) >= need) a = f; else b = f; }
        M.f = a;
      }
      { const f = Math.min(LEGS[1].f, LEGS[4].f);
        for (const q of [1, 4]) LEGS[q].mid += f * (LEGS[q].want - LEGS[q].mid); }
      for (const L of LEGS) {
        /* the foot track, as an offset of the tibia-tarsus joint from its rest position */
        const ph = cyc + L.ph, phi = ph - Math.floor(ph), mid = L.mid;
        let dx, za = 0, zt = 0, dyo = 0;
        if (phi < DUTY) dx = mid + Sb * (0.5 - phi / DUTY);
        else {   // swing: a cubic that leaves and meets the floor at the floor's own speed, so the foot does not scuff
          const u = (phi - DUTY) / (1 - DUTY), u2 = u * u, u3 = u2 * u, h = L.lift * Lm, w = (u - 0.10) / 0.78;
          dx = mid + Sb * (-2 * u3 + 3 * u2 - 0.5) - Sb * (1 - DUTY) / DUTY * (2 * u3 - 3 * u2 + u);
          za = h * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.8)), 1.4);                // the joint rises at once,
          zt = w > 0 && w < 1 ? 0.85 * h * Math.pow(Math.sin(Math.PI * w), 1.6) : 0;   // the tip leaves later and lands earlier
          dyo = 0.035 * Lm * Math.sin(Math.PI * u);
        }
        solve(L, dx, dyo, za, zt, amt, R, ro, rootP, 0);
      }
    }
    /* antennae: the two sweep out of step, the whip taps faster than the shaft swings */
    for (const a of ANT) {
      axisAngle(tmpA, 0, 0, 0, 1, a.sgn * (0.14 * Math.sin(time * 2.2 + a.ph) + 0.05 * Math.sin(time * 3.7 + 2 * a.ph)) * amt);
      axisAngle(tmpB, 0, 0, 1, 0, (0.10 * Math.sin(time * 2.9 + a.ph * 1.3) + 0.04 * Math.sin(time * 5.3 + a.ph)) * amt);
      mul3(tmpA, 0, tmpB, 0, Rl, a.a1 * 9);
      axisAngle(tmpA, 0, 0, 0, 1, a.sgn * 0.13 * Math.sin(time * 2.2 + a.ph + 1.1) * amt);
      axisAngle(tmpB, 0, 0, 1, 0, 0.10 * Math.sin(time * 4.4 + a.ph * 1.7) * amt);
      mul3(tmpA, 0, tmpB, 0, Rl, a.a2 * 9);
      axisAngle(Rl, a.a3 * 9, 0, 1, 0, 0.09 * Math.sin(time * 4.4 + a.ph * 1.7 - 0.9) * amt);
    }
    /* the head holds its line against the body's turning and looks about; the waist and gaster follow a little late */
    axisAngle(tmpA, 0, 0, 0, 1, -0.7 * yaw + (0.05 * Math.sin(time * 0.9) + 0.02 * Math.sin(time * 2.3 + 1)) * amt);
    axisAngle(tmpB, 0, 0, 1, 0, -0.7 * pitch + 0.025 * Math.sin(time * 0.7 + 2) * amt);
    mul3(tmpA, 0, tmpB, 0, m3c, 0); axisAngle(tmpA, 0, 1, 0, 0, -0.7 * roll); mul3(m3c, 0, tmpA, 0, Rl, jix.b_h * 9);
    axisAngle(tmpA, 0, 0, 0, 1, 0.022 * Math.sin(p - 0.9) * amt); axisAngle(tmpB, 0, 0, 1, 0, 0.012 * Math.sin(2 * p + 0.3) * amt);
    mul3(tmpA, 0, tmpB, 0, Rl, jix.b_a_1 * 9);
    axisAngle(Rl, jix.b_a_3 * 9, 0, 1, 0, 0.030 * Math.sin(p * 2 - 0.4) * amt);
    axisAngle(Rl, jix.b_a_4 * 9, 0, 1, 0, 0.014 * Math.sin(p * 2 - 1.0) * amt);
    /* mandibles: held a little open, and never quite still. They turn in their own plane: about the axis square to the
       line across their two bases and to the line from the neck to the middle of those bases. */
    {
      const mr = jix.ma_r * 3, ml = jix.ma_l * 3, bh = jix.b_h * 3;
      const fx = (J[mr] + J[ml]) / 2 - J[bh], fy = (J[mr + 1] + J[ml + 1]) / 2 - J[bh + 1], fz = (J[mr + 2] + J[ml + 2]) / 2 - J[bh + 2];
      const lx = J[ml] - J[mr], ly = J[ml + 1] - J[mr + 1], lz = J[ml + 2] - J[mr + 2];
      let nx = fy * lz - fz * ly, ny = fz * lx - fx * lz, nz = fx * ly - fy * lx; const nl = Math.hypot(nx, ny, nz);
      if (nl > 1e-9) {
        nx /= nl; ny /= nl; nz /= nl;
        const open = MAND_OPEN + 0.045 * Math.sin(time * 0.83) + 0.025 * Math.sin(time * 2.17 + 1.3), dif = 0.012 * Math.sin(time * 1.31);
        axisAngle(Rl, jix.ma_r * 9, nx, ny, nz, -(open + dif) * amt);
        axisAngle(Rl, jix.ma_l * 9, nx, ny, nz, (open - dif) * amt);
      }
    }
    for (let j = 0; j < NJ; j++) {
      const pj = parents[j], o = j * 9, o3 = j * 3;
      if (pj < 0) { Rg.set(Rl.subarray(o, o + 9), o); Jp[o3] = rootP[0]; Jp[o3 + 1] = rootP[1]; Jp[o3 + 2] = rootP[2]; }
      else {
        const po = pj * 9, p3 = pj * 3;
        if (!GSET[j]) mul3(Rg, po, Rl, o, Rg, o);
        const dx = J[o3] - J[p3], dy = J[o3 + 1] - J[p3 + 1], dz = J[o3 + 2] - J[p3 + 2];
        Jp[o3] = Jp[p3] + Rg[po] * dx + Rg[po + 1] * dy + Rg[po + 2] * dz;
        Jp[o3 + 1] = Jp[p3 + 1] + Rg[po + 3] * dx + Rg[po + 4] * dy + Rg[po + 5] * dz;
        Jp[o3 + 2] = Jp[p3 + 2] + Rg[po + 6] * dx + Rg[po + 7] * dy + Rg[po + 8] * dz;
      }
      const a = j * 12, x = J[o3], y = J[o3 + 1], z = J[o3 + 2];
      for (let r = 0; r < 3; r++) {
        out[a + r * 4] = Rg[o + r * 3]; out[a + r * 4 + 1] = Rg[o + r * 3 + 1]; out[a + r * 4 + 2] = Rg[o + r * 3 + 2];
        out[a + r * 4 + 3] = Jp[o3 + r] - (Rg[o + r * 3] * x + Rg[o + r * 3 + 1] * y + Rg[o + r * 3 + 2] * z);
      }
    }
    return Sb * WALK_HZ / DUTY;
  }
  let gOff = 0, gT = 0;   // the floor's offset, carried from frame to frame: its speed changes with the ant's stride

  /* ---------------------------------------------------------------- the shape map (2D) */
  const mapC = $('#map'), mx = mapC.getContext('2d');
  const css = () => { const s = getComputedStyle(document.documentElement); const g = n => s.getPropertyValue(n).trim(); return { paper: g('--paper'), ink: g('--ink'), ink2: g('--ink-2'), rule: g('--rule'), s1: g('--series-1'), s2: g('--series-2'), trace: g('--trace'), body: g('--f-body'), label: g('--f-label'), display: g('--f-display') }; };
  let TOK = css();
  const PTS = MAP.points;
  const ext = k => { let lo = 0, hi = 0; for (const p of PTS) { lo = Math.min(lo, p.z[k]); hi = Math.max(hi, p.z[k]); } return [Math.min(lo, -SIG) - 0.35, Math.max(hi, SIG) + 0.35]; };
  const EX = ext(0), EY = ext(1);
  const order = PTS.map((_, i) => i).sort((a, b) => ((a * 7919) % 104729) - ((b * 7919) % 104729));   // a fixed shuffle
  const rank = new Float32Array(PTS.length); order.forEach((p, k) => { rank[p] = k / PTS.length; });
  const PAD = { l: 46, r: 14, t: 14, b: 44 };
  const small = () => mapC.clientWidth < 220;       // a small map: no axis lettering, no label at the marker
  const mapXY = (z0, z1) => [PAD.l + (z0 - EX[0]) / (EX[1] - EX[0]) * (mapC.width - PAD.l - PAD.r), mapC.height - PAD.b - (z1 - EY[0]) / (EY[1] - EY[0]) * (mapC.height - PAD.t - PAD.b)];
  function drawMap(appear, marks) {   // marks: [{ z: [component 1, component 2], label }]
    const W = mapC.width, H = mapC.height, k = W / mapC.clientWidth || 2, sm = small();
    PAD.l = sm ? 6 * k : 23 * k; PAD.b = sm ? 6 * k : 22 * k; PAD.r = PAD.t = 7 * k;
    mx.clearRect(0, 0, W, H);
    mx.lineWidth = 1 * k; mx.strokeStyle = TOK.rule;
    const [x0, y0] = mapXY(0, 0);
    mx.beginPath(); mx.moveTo(PAD.l, y0); mx.lineTo(W - PAD.r, y0); mx.moveTo(x0, PAD.t); mx.lineTo(x0, H - PAD.b); mx.stroke();
    mx.strokeRect(PAD.l, PAD.t, W - PAD.l - PAD.r, H - PAD.t - PAD.b);
    if (!sm) {
      mx.fillStyle = TOK.ink2; mx.font = `${11.5 * k}px ${TOK.label}`; mx.textAlign = 'center';
      const ax1 = `component 1 · ${(MAP.ratio[0] * 100).toFixed(0)} %`, ax1long = ax1 + ' of the variation';   // the long form only where it fits under the plot
      mx.fillText(mx.measureText(ax1long).width <= W - PAD.l - PAD.r ? ax1long : ax1, (PAD.l + W - PAD.r) / 2, H - 7 * k);
      mx.save(); mx.translate(14 * k, (PAD.t + H - PAD.b) / 2); mx.rotate(-Math.PI / 2); mx.fillText(`component 2 · ${(MAP.ratio[1] * 100).toFixed(0)} %`, 0, 0); mx.restore();
    }
    const r = (sm ? 2.6 : 3.6) * k;
    for (let i = 0; i < PTS.length; i++) {
      const g = clamp01((appear - rank[i]) * 14); if (g <= 0) continue;
      const p = PTS[i], [x, y] = mapXY(p.z[0], p.z[1]);
      mx.beginPath(); mx.arc(x, y, (r + (sm ? 1 : 1.6) * k) * g, 0, 6.2832); mx.fillStyle = TOK.paper; mx.fill();
      mx.beginPath(); mx.arc(x, y, r * g, 0, 6.2832); mx.fillStyle = p.set === 'antscan' ? TOK.s1 : TOK.s2; mx.fill();
    }
    for (const m of marks) {
      const [x, y] = mapXY(m.z[0], m.z[1]);
      mx.beginPath(); mx.arc(x, y, 8.5 * k, 0, 6.2832); mx.lineWidth = 5 * k; mx.strokeStyle = TOK.paper; mx.stroke();
      mx.beginPath(); mx.arc(x, y, 8.5 * k, 0, 6.2832); mx.lineWidth = 2 * k; mx.strokeStyle = TOK.ink; mx.stroke();
    }
    const named = sm ? [] : marks.filter(m => m.label);
    named.forEach((m, i) => {
      const [x, y] = mapXY(m.z[0], m.z[1]), label = m.label;
      mx.font = `italic 500 ${15 * k}px ${TOK.display}`;
      /* one name: above its mark where there is room. Two names: the upper mark's above, the lower mark's below */
      const o = named.length === 2 ? named[1 - i] : null;
      const w = mx.measureText(label).width, above = o ? (m.z[1] > o.z[1] || (m.z[1] === o.z[1] && i === 0)) : y - 16 * k > PAD.t + 16 * k;
      mx.textAlign = 'center';
      const tx = Math.max(PAD.l + w / 2 + 6 * k, Math.min(W - PAD.r - w / 2 - 6 * k, x)), ty = above ? y - 16 * k : y + 28 * k;
      mx.lineWidth = 5 * k; mx.strokeStyle = TOK.paper; mx.lineJoin = 'round'; mx.strokeText(label, tx, ty);
      mx.fillStyle = TOK.ink; mx.fillText(label, tx, ty);
    });
  }
  const tip = $('#tip');
  mapC.addEventListener('pointermove', e => {
    const b = mapC.getBoundingClientRect(), k = mapC.width / b.width, x = (e.clientX - b.left) * k, y = (e.clientY - b.top) * k;
    let best = -1, bd = (12 * k) ** 2;
    for (let i = 0; i < PTS.length; i++) { const [px, py] = mapXY(PTS[i].z[0], PTS[i].z[1]), d = (px - x) ** 2 + (py - y) ** 2; if (d < bd) { bd = d; best = i; } }
    if (best < 0 || state.appear < 1) { tip.classList.add('gone'); return; }
    const p = PTS[best], sb = stage.getBoundingClientRect(), [px, py] = mapXY(p.z[0], p.z[1]);
    tip.textContent = ''; const nm = el('i', '', p.name); const b1 = el('b'); b1.append(nm);
    tip.append(b1, ` · ${p.set === 'antscan' ? 'AntScan scan' : 'tunosemi model'} · ${p.z[0].toFixed(1)}, ${p.z[1].toFixed(1)}`);
    tip.style.left = (b.left - sb.left + px / k) + 'px'; tip.style.top = (b.top - sb.top + py / k) + 'px'; tip.classList.remove('gone');
  });
  mapC.addEventListener('pointerleave', () => tip.classList.add('gone'));

  /* ---------------------------------------------------------------- lettering */
  const chapters = $('#chapters');
  CH.forEach((c, i) => {
    const li = el('li'), b = el('button'); b.type = 'button';
    b.append(el('span', 'n', String(i + 1).padStart(2, '0')), el('span', 't', c.nav), el('span', 'bar'));
    b.addEventListener('click', () => { jump(c.t0 + 0.001); try { location.hash = c.id; } catch (e) { /* the host may refuse */ } });
    li.append(b); chapters.append(li); c.li = li; c.bar = b.querySelector('.bar');
  });
  const legend = $('#legend');
  for (const l of S.legend) { const li = el('li'), sw = el('i'); sw.style.background = l.color; li.append(sw, l.label); legend.append(li); }
  const srcLabel = d => d.set === 'antscan' ? 'AntScan · micro-CT scan' : 'tunosemi · artist model';
  const tags = demos.map(o => { const t = $('#tag' + o.i); t.querySelector('.src').textContent = srcLabel(o.d); t.querySelector('.nm').textContent = o.d.name; return t; });
  $('#sub').textContent = `How ${MAP.n} ants became one mesh that walks`;
  // about sheet
  for (const c of CH) { const li = document.createElement('li'), b = document.createElement('b'); b.textContent = c.nav + '. '; li.append(b, c.p); $('#about-steps').append(li); }
  $('#sub').textContent = `How ${MAP.n} ants became one mesh that walks`;
  $('#about-as').textContent = `Used here: ${MAP.n_antscan} workers. Shown: ` + [...DEMO, ...HERO].filter(d => d.set === 'antscan').map(d => `${d.name} (${d.code})`).filter((v, i, a) => a.indexOf(v) === i).join(', ') + '.';
  const tu = $('#about-tu'); tu.append(`Used here: ${MAP.n_tunosemi} models. Shown: `);
  [...DEMO, ...HERO].filter(d => d.set === 'tunosemi').filter((d, i, a) => a.findIndex(x => x.id === d.id) === i).forEach((d, i) => {
    if (i) tu.append(', ');
    const a = el('a', '', d.name); a.href = d.url; a.target = '_blank'; a.rel = 'noopener'; tu.append(a, ` (${d.lic})`);
  });
  tu.append('.');
  $('#about-map').textContent = `Every dot is one ant: its registered mesh of ${fmt(NV)} points, with the pose undone and made symmetric. The two axes are the first two principal components of all ${MAP.n} meshes together, in standard deviations; they hold ${(MAP.ratio[0] * 100).toFixed(0)} % and ${(MAP.ratio[1] * 100).toFixed(0)} % of the variation, and ${MAP.k90} components reach 90 %. The map, the average ant and the two components shown are those of the combined shape model of both collections. The ants that walk in the last chapter come in two forms. First as the combined model with ${MAP.k_model} components describes them: ${MAP.k_model} numbers per ant, which hold ${SHARE} % of the variation in shape; this is the compressed shape model. Then with everything else that the registration measured on that specimen, point by point: the same model in its form with one shape key per ant. That detail (spines, sculpture) is not part of the compressed model. `;
  { const a = el('a', '', 'Ant morph parade'); a.href = PARADE; a.target = '_blank'; a.rel = 'noopener'; $('#about-map').append('The ', a, ' shows every ant of both collections in the same two forms.'); }
  $('#map-note').textContent = '';
  const tb = $('#tbl tbody');
  const rows = PTS.map(p => ({ Ant: p.name, Source: p.set === 'antscan' ? 'AntScan scan' : 'tunosemi model', 'Component 1': p.z[0].toFixed(2), 'Component 2': p.z[1].toFixed(2) }));
  for (const r of rows) { const tr = el('tr'); tr.append(el('td', '', r.Ant), el('td', '', r.Source), el('td', 'num', r['Component 1']), el('td', 'num', r['Component 2'])); tb.append(tr); }
  addEventListener('claude:export', e => { try { e.detail.setRows('#tbl', rows); } catch (err) { /* older hosts */ } });
  const about = $('#about');
  $('#b-about').addEventListener('click', () => { about.classList.remove('gone'); $('#b-close').focus(); wasPlaying = playing; setPlaying(false); });
  const closeAbout = () => { about.classList.add('gone'); $('#b-about').focus(); if (wasPlaying) setPlaying(true); };
  $('#b-close').addEventListener('click', closeAbout);
  addEventListener('keydown', e => { if (e.key === 'Escape' && !about.classList.contains('gone')) closeAbout(); });

  /* ---------------------------------------------------------------- layout and camera */
  let W = 1, H = 1, wide = true, mapBot = 0, mapX1 = 0.97, legX1 = 0, capY1 = -1, mastY = -1, tagH = 46;   // narrow layout, measured when needed (fractions of the stage): top and right edge of the single model's box; lower edge of the scene where the caption lies over the stage (0: it does not; -1: not measured)
  function resize() {
    W = stage.clientWidth; H = stage.clientHeight; wide = W > 720 && W > H * 1.05;
    renderer.setSize(W, H, false); camera.aspect = W / H; mapBot = 0; mapX1 = 0.97; legX1 = 0; capY1 = -1; mastY = -1;
    const k = Math.min(devicePixelRatio || 1, 2), s = Math.round(mapC.clientWidth * k) || 560;
    if (mapC.width !== s) { mapC.width = mapC.height = s; }
    dirty = true;
  }
  const camDir = new THREE.Vector3(), camRight = new THREE.Vector3(), camUp = new THREE.Vector3(), target = new THREE.Vector3();
  function frame(az, elv, halfW, halfH, box, tz) {   // put a box of halfW x halfH (camera plane) into the free part of the stage
    const ce = Math.cos(elv);
    camDir.set(Math.cos(az) * ce, Math.sin(az) * ce, Math.sin(elv));
    camRight.set(-Math.sin(az), Math.cos(az), 0);
    camUp.crossVectors(camRight, camDir).multiplyScalar(-1);
    const th = Math.tan(FOV * Math.PI / 360), fw = box.x1 - box.x0, fh = box.y1 - box.y0;
    const dist = Math.max(halfW / (th * camera.aspect * fw), halfH / (th * fh));
    target.set(0, 0, tz);
    camera.position.copy(target).addScaledVector(camDir, dist);
    camera.lookAt(target);
    camera.setViewOffset(W, H, (0.5 - (box.x0 + box.x1) / 2) * W, (0.5 - (box.y0 + box.y1) / 2) * H, W, H);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }
  const proj = new THREE.Vector3();
  function place(node, x, y, z) {
    proj.set(x, y, z).project(camera);
    node.style.left = ((proj.x * 0.5 + 0.5) * W) + 'px'; node.style.top = ((-proj.y * 0.5 + 0.5) * H) + 'px';
  }

  /* ---------------------------------------------------------------- the timeline -> the scene */
  const state = { appear: 0 };
  let userAz = 0, lastCi = -1, lastStep = '';
  const heroNm = $('#hero-nm'), heroSub = $('#hero-sub'), heroBox = $('#hero'), holo = $('#holo'), sideLegend = $('#side-legend'), sideMap = $('#side-map');
  const show = (node, on) => node.classList.toggle('hide', !on);
  const SPIN = 0.2;

  function letter(x) {   // heading, text, steps and, where the chapter has one, the link under them
    $('#cap-h').textContent = x.h; $('#cap-p').textContent = x.p;
    const st = $('#cap-step'); st.textContent = ''; x.steps.forEach(q => st.append(el('span', '', q[1])));
    const more = $('#cap-more'); more.textContent = '';
    if (x.more) { const a = el('a', '', x.more.text); a.href = x.more.href; a.target = '_blank'; a.rel = 'noopener'; more.append(a); }
  }
  function measureCaption() {   // narrow layout with the caption over the stage (a tablet held upright): the scene ends above the tallest caption of all chapters
    const cap = $('#cap'), top0 = stage.getBoundingClientRect().top;
    capY1 = 0;
    if (wide || cap.getBoundingClientRect().top - top0 >= 0.99 * H) return;
    let top = 1e9;
    CH.forEach(x => { letter(x); top = Math.min(top, cap.getBoundingClientRect().top - top0); });
    capY1 = Math.max(0.5, Math.min(0.84, top / H - 0.02)); lastCi = -1;   // lastCi: the lettering of the current chapter is written again below
  }
  function apply(T) {
    const { ci, u, c } = locate(T);
    if (capY1 < 0) measureCaption();
    // lettering
    if (ci !== lastCi) {
      lastCi = ci;
      $('#cap-no').textContent = String(ci + 1).padStart(2, '0') + ' / ' + String(CH.length).padStart(2, '0');
      letter(c);
      CH.forEach((x, i) => { x.li.classList.toggle('on', i === ci); x.li.firstChild.setAttribute('aria-current', i === ci ? 'step' : 'false'); });
      lastStep = '';
    }
    let si = -1; c.steps.forEach((s, i) => { if (u >= s[0]) si = i; });
    const key = ci + ':' + si;
    if (key !== lastStep) { lastStep = key; [...$('#cap-step').children].forEach((n, i) => n.classList.toggle('on', c.id === 'sources' || i === si)); }
    CH.forEach((x, i) => { x.bar.style.width = (i < ci ? 100 : i > ci ? 0 : 100 * u / x.t) + '%'; });

    // which side panel is up, and the free part of the stage
    const legendOn = (ci === 2 && u > 0.6) || (ci === 3 && u < 5), mapOn = (ci === 4 && u > 0.5) || ci === 5;
    show(sideLegend, legendOn); show(sideMap, mapOn);
    const solo = ci === 4 ? ease(seg(u, M0, M1)) : ci === 5 ? 1 : 0;       // 0: two ants side by side, 1: one ant
    state.side = Math.max(ci === 2 ? smooth(seg(u, 0.6, 1.5)) : ci === 3 ? 1 - smooth(seg(u, 5, 5.9)) : 0, ci === 4 ? smooth(seg(u, 0.5, 1.4)) : ci === 5 ? 1 : 0);
    const panel = wide ? Math.min(300, 0.30 * W) + 2 * Math.max(16, 0.03 * W) : 0;
    const mapSide = ci >= 4 ? state.side : 0;
    const driveBox = ci === 5 ? 1 : ci === 4 ? smooth(seg(u, 12.5, 15)) : 0;   // the walking model: below its name (wide) or below the map (narrow)
    if (!wide && mapOn && !mapBot) {   // narrow layout: the free room is beside the shape map or below it, whichever holds the larger ant
      const r = sideMap.getBoundingClientRect(), s0 = stage.getBoundingClientRect(), yEnd = capY1 || 0.84;
      const below = Math.max(0.3, Math.min((r.bottom - s0.top + 8) / H, 0.62)), beside = (r.left - s0.left) / W - 0.02;
      const useBeside = Math.min((beside - 0.03) * W / 2.2, (yEnd - 0.2) * H) > Math.min(0.94 * W / 2.2, (yEnd - below) * H);
      mapBot = useBeside ? 0.2 : below; mapX1 = useBeside ? beside : 0.97;
    }
    if (!wide && legendOn && !legX1) {   // narrow layout: a legend that stands at the right (not the bar below the ants of the phone layout) takes its width off the scene
      const l = (sideLegend.getBoundingClientRect().left - stage.getBoundingClientRect().left) / W;
      legX1 = l > 0.5 ? l - 0.02 : 0.97;
    }
    const y1n = lerp(0.97, 0.84, Math.max(state.side - mapSide, ci === 5 ? 1 : 0));
    const box = wide ? { x0: 0.02, x1: 1 - state.side * panel / W, y0: lerp(0.2, 0.25, driveBox), y1: 0.76 } : { x0: 0.03, x1: lerp(lerp(0.97, legX1 || 0.97, state.side - mapSide), mapX1, mapSide), y0: lerp(0.2, mapBot || 0.3, mapSide), y1: capY1 > 0 ? Math.min(y1n, capY1) : y1n };
    // camera: two ants from above their side; one ant lower and closer
    const drive = ci === 5 ? 1 : ci === 4 ? smooth(seg(u, 12.5, 15)) : 0;
    const az = lerp(-1.15, -0.95, drive) + (ci === 5 ? 0.22 * Math.sin((T - CH[5].t0) * 0.21) : 0);
    const elv = lerp(lerp(0.62, 0.5, solo), 0.3, drive);
    const wider = ci === 4 ? 1 + WIDER * ease(seg(u, U0, U1)) : 1;   // two ants in the rest pose, legs out, need more room than two scans
    const sep = (wide ? 2.15 : 1.5) * (ci === 4 ? 1 + APART * ease(seg(u, U0, U1)) : 1);
    const hover = ci === 3 ? smooth(seg(u, 0, 1)) * (1 - smooth(seg(u, 3.4, 5))) : 0;      // room for the template above the scans
    const halfW = lerp((wide ? 2.1 : 1.02) * wider, wide ? 1.12 : 1.28, solo), halfH = lerp((wide ? 0.95 : 1.62) * (1 + 0.42 * hover) * wider, lerp(0.92, 0.72, drive), solo);
    const tz = lerp(0.3, 0.22, solo) + 0.3 * hover;
    let fitW = halfW, fitH = halfH;
    if (ci === 5 || (ci === 4 && u >= 13.4)) {   // one walking model: keep all of it inside the free box
      const k5 = ci === 5 ? Math.min(HERO.length - 1, Math.floor(u / STEP)) : 0;
      const ha = HERO[k5], hb = ci === 5 ? HERO[(k5 + 1) % HERO.length] : HERO[0];
      const m5 = ci === 5 ? ease(seg(u - k5 * STEP, HOLD, STEP)) : 1, on5 = ci === 5 ? 1 : ease(seg(u, 13.5, 14.8));
      let r = heroReach(ha, az, elv, tz, userAz); const wa = r[0], ua = r[1];
      r = heroReach(hb, az, elv, tz, userAz);
      fitW = lerp(halfW, Math.max(halfW, 1.07 * lerp(wa, r[0], m5)), on5); fitH = lerp(halfH, Math.max(halfH, 1.07 * lerp(ua, r[1], m5)), on5);
    }
    frame(az, elv, fitW, fitH, box, tz);
    if (ci <= 4 && solo < 1 && !POSTER) {   // the name tags above the two source ants stay clear of the page title: step back as far as that needs
      if (mastY < 0) {
        mastY = $('.mast').getBoundingClientRect().bottom - stage.getBoundingClientRect().top;
        tagH = Math.max(...tags.map(t => t.offsetHeight)) || 46;
      }
      const yMin = mastY + 8 + tagH, yc = (box.y0 + box.y1) / 2 * H;
      let zoom = 1;
      for (let it = 0; it < 2 && yc > yMin + 40; it++) {
        let need = 1;
        demos.forEach(o => {
          const off = (o.i ? 1 : -1) * sep / 2 * (1 - solo);
          if (wide) proj.copy(camRight).multiplyScalar(off); else proj.copy(camUp).multiplyScalar(-off);
          proj.z += o.top - o.d.floor + 0.3; proj.project(camera);
          const py = (-proj.y * 0.5 + 0.5) * H;
          if (py < yMin) need = Math.max(need, (yc - py) / (yc - yMin));
        });
        if (need < 1.002) break;
        zoom *= 1 + (need - 1) * (1 - solo);
        frame(az, elv, fitW * zoom, fitH * zoom, box, tz);
      }
    }

    // the two source ants
    const tAll = T, c4 = CH[4].t0;
    demos.forEach(o => {
      const d = o.d, s = o.i ? 1 : -1, su = o.scan.material.uniforms, tu = o.tmpl.material.uniforms;
      const on = ci <= 4;
      o.G.visible = on; if (!on) { show(tags[o.i], false); return; }
      // place and turn
      const off = s * sep / 2 * (1 - solo);
      if (wide) o.G.position.copy(camRight).multiplyScalar(off); else o.G.position.copy(camUp).multiplyScalar(-off);
      o.G.position.z -= d.floor;
      const free = o.angle0 + SPIN * Math.min(tAll, c4), goal = Math.round(free / (2 * Math.PI)) * 2 * Math.PI;
      o.G.rotation.z = (ci < 4 ? free : lerp(free, goal, ease(seg(u, U0, U1)))) + userAz;
      // scan surface
      const xray = ci === 1 ? smooth(seg(u, 0, 1.5)) : ci === 2 ? 1 - smooth(seg(u, 0, 1.2)) : ci === 3 ? smooth(seg(u, 0, 1.2)) : 0;
      const alpha = ci < 3 ? 1 : ci === 3 ? 1 - smooth(seg(u, 8, 10)) : 0;
      o.scan.visible = alpha > 0.002;
      su.uXray.value = xray; su.uAlpha.value = alpha;
      su.uPaint.value = ci >= 2 ? 1 : 0;
      su.uSweep.value = ci === 2 ? lerp(o.xr[1] + 0.1, o.xr[0] - 0.1, ease(seg(u, 0.8, 4.4))) : -9;
      su.uClip.value.set(-99, 99);
      setBlend(o.scan.material);
      // traces
      const tOn = ci === 1 || (ci === 2 && u < 1.1);
      traceMat.opacity = ci === 2 ? 1 - seg(u, 0, 1) : 1;
      o.traces.forEach((m, k) => {
        m.visible = tOn; if (!tOn) return;
        const g = ci === 1 ? ease(seg(u, 1.2 + 0.33 * k, 3.0 + 0.33 * k)) : 1;
        m.geometry.setDrawRange(0, Math.floor(g * m.userData.n) * m.userData.per);
      });
      // joints
      const jOn = (ci === 1 && u > 5.5) || ci === 2 || (ci === 3 && u < 5.5);
      o.dots.visible = o.rims.visible = o.bones.visible = jOn;
      if (jOn) {
        const out = ci === 2 ? 1 - seg(u, 5.6, 7) : ci === 3 ? Math.min(seg(u, 0.2, 0.9), 1 - seg(u, 4.6, 5.4)) : 1;
        poseSkeleton(o, j => (ci === 1 ? seg(u, 5.6 + 0.035 * j, 6.2 + 0.035 * j) : 1) * out, -99, 99);
      }
      // template
      const tAlpha = ci === 3 ? smooth(seg(u, 0.2, 1.2)) : ci === 4 ? (o.i ? 1 - smooth(seg(u, M1, M1 + 0.5)) : (u < M1 ? 1 : 0)) : 0;   // 'Distil': both until they have met as the same mesh; then one goes, and the single model stands in for the other
      o.tmpl.visible = tAlpha > 0.002;
      if (o.tmpl.visible) {
        tu.uAlpha.value = tAlpha; tu.uClip.value.set(-99, 99);
        if (ci === 3 && u < 5.2) { setState(o.tmpl, 't_rest', d.tag + '_prior'); tu.uOffA.value.copy(o.offLift); tu.uOffB.value.set(0, 0, 0); tu.uMix.value = ease(seg(u, 1.4, 4.6)); }
        else if (ci === 3) { setState(o.tmpl, d.tag + '_prior', d.tag + '_fit'); tu.uOffA.value.set(0, 0, 0); tu.uOffB.value.set(0, 0, 0); tu.uMix.value = ease(seg(u, 5.4, 9)); }
        else if (u < M0) { setState(o.tmpl, d.tag + '_fit', d.tag + '_rest'); tu.uOffA.value.set(0, 0, 0); tu.uOffB.value.copy(o.offRest); tu.uMix.value = ease(seg(u, U0, U1)); }
        else { setState(o.tmpl, d.tag + '_rest', 'm_mean'); tu.uOffA.value.copy(o.offRest); tu.uOffB.value.copy(o.offMean); tu.uMix.value = ease(seg(u, M0, M1)); }   // each ant blends into the average ant on its way to the other
        setBlend(o.tmpl.material);
      }
      o.sh.material.opacity = ci === 4 ? 1 - seg(u, M1 - 0.9, M1) : 1;
      // label
      const tagOn = ci <= 2 || (ci === 3 && u > 9.6) || (ci === 4 && u < 0.4);
      show(tags[o.i], tagOn && !POSTER);
      if (tagOn) place(tags[o.i], o.G.position.x, o.G.position.y, o.G.position.z + o.top + 0.3);
    });

    // the model
    const mOn = (ci === 4 && u >= M1 - 0.9) || ci === 5;   // its shadow comes first, while the shadows of the two ants go
    MG.visible = mOn;
    let mark = null, label = '', walk = 0, marks = null;
    if (ci === 4 && u < 5.6) {   // both source ants on the map; a blend of meshes is a straight line there, and it ends in the centre
      const m = ease(seg(u, M0, M1));
      marks = demos.filter(o => o.d.point >= 0).map((o, i) => { const z = PTS[o.d.point].z; return { z: [lerp(z[0], 0, m), lerp(z[1], 0, m)], label: m > 0.95 ? (i ? '' : 'the average ant') : o.d.name }; });
    }
    if (mOn) {
      const mu = model.material.uniforms, bones = mu.uBone.value;
      MG.rotation.z = userAz; MG.position.set(0, 0, 0);
      let floorA, floorB, mix, JA = null, JB = null, hero = null, detail = 0;
      model.visible = !(ci === 4 && u < M1);
      if (ci === 4 && u < 5.6) {   // the average ant, where the two source ants have met
        setState(model, 'm_mean', 'm_mean'); mix = 0;
        floorA = floorB = MAP.mean_floor;
      } else if (ci === 4 && u < 13.4) {
        const k = u < 9.6 ? 0 : 1, a = k ? seg(u, 9.8, 13.2) : seg(u, 5.8, 9.4);
        setState(model, 'm_mean', 'm_plus' + k); mix = Math.sin(2 * Math.PI * a);
        floorA = floorB = MAP.mean_floor;
        mark = k ? [0, SIG * mix] : [SIG * mix, 0]; label = 'component ' + (k + 1);
      } else if (ci === 4) {
        setState(model, 'm_mean', HERO[0].tag + '_pc'); mix = ease(seg(u, 13.5, 14.8));
        floorA = MAP.mean_floor; floorB = HERO[0].floor_pc; JA = MAP.mean_joints; JB = HERO[0].joints_pc;
        walk = smooth(seg(u, 13.8, 15)); mark = [HERO[0].z[0] * mix, HERO[0].z[1] * mix]; label = mix > 0.5 ? HERO[0].name : '';
      } else {
        const k = Math.min(HERO.length - 1, Math.floor(u / STEP)), v = u - k * STEP, a = HERO[k], b = HERO[(k + 1) % HERO.length];
        if (v < HOLD) {   // this ant as the model's components describe it, then with its registered detail on top
          setState(model, a.tag + '_pc', a.tag); mix = ease(seg(v, D0, D1)); detail = mix;
          floorA = a.floor_pc; floorB = a.floor; JA = a.joints_pc; JB = a.joints;
          mark = [a.z[0], a.z[1]]; hero = a;
        } else {          // on to the next ant, as the model's components describe that one
          setState(model, a.tag, b.tag + '_pc'); mix = ease(seg(v, HOLD, STEP)); detail = 1 - mix;
          floorA = a.floor; floorB = b.floor_pc; JA = a.joints; JB = b.joints_pc;
          mark = [lerp(a.z[0], b.z[0], mix), lerp(a.z[1], b.z[1], mix)]; hero = mix < 0.5 ? a : b;
        }
        walk = 1; label = hero.name;
      }
      mu.uMix.value = mix;
      mu.uOffA.value.set(modelOff[0], modelOff[1], -floorA); mu.uOffB.value.set(modelOff[0], modelOff[1], -floorB);
      if (JA) for (let i = 0; i < NJ * 3; i++) Jc[i] = lerp(JA[i], JB[i], mix) + (i % 3 === 2 ? -lerp(floorA, floorB, mix) : modelOff[i % 3]);
      const vFloor = walkPose(T, JA ? walk : 0, bones), dT = T - gT; gT = T;
      if (dT > 0 && dT < 0.25) gOff = (gOff + dT * vFloor * walk) % 0.17;   // while it plays: the dots keep pace with the planted feet
      mu.uAlpha.value = 1; setBlend(model.material);
      ground.material.uniforms.uA.value = walk; ground.material.uniforms.uOff.value = gOff;
      msh.material.opacity = ci === 4 ? seg(u, M1 - 0.9, M1) : 1;
      show(heroBox, ci === 5 && !POSTER);
      if (hero && heroNm.textContent !== hero.name) {
        heroNm.textContent = hero.name;
        heroSub.textContent = (hero.set === 'antscan' ? 'from an AntScan scan' : 'from a tunosemi model') + (hero.sub ? ' · ' + hero.sub : '');
      }
      const dOn = detail > 0.5 ? '1' : '0';
      if (holo.dataset.d !== dOn) { holo.dataset.d = dOn; holo.textContent = dOn === '1' ? 'MODEL + REGISTERED DETAIL' : `HOLOTYPE MODEL · ${MAP.k_model} COMPONENTS`; holo.classList.toggle('detail', dOn === '1'); }
      if (wide) heroBox.style.left = ((box.x0 + box.x1) / 2 * 100) + '%'; else heroBox.style.left = '50%';
    } else show(heroBox, false);

    // shape map
    const appear = ci === 4 ? seg(u, 0.8, 5) * 1.08 : ci === 5 ? 1.08 : 0;
    state.appear = appear;
    if (mapOn) {
      drawMap(appear, marks || (mark ? [{ z: mark, label }] : []));
      const cnt = Math.min(PTS.length, Math.round(clamp01(appear) * PTS.length));
      if (cnt !== state.cnt) { state.cnt = cnt; const n = $('#map-note'); n.textContent = ''; n.append(el('b', '', String(cnt)), ` of ${PTS.length} ants placed`); }
    }
    canvas.style.opacity = POSTER ? 1 : Math.min(seg(T, 0, 0.7), 1 - seg(T, TOTAL - 0.6, TOTAL));
  }
  DEMO.forEach(d => { d.point = PTS.findIndex(p => p.id === d.id && p.set === d.set); });

  /* a still of the whole process on one ant: scan, traced and split into parts, fitted model (the page's thumbnail) */
  function poster() {
    document.body.classList.add('poster');
    for (const id of ['#cap', '.tl', '#b-about', '#sub', '#side-legend', '#side-map', '#hero', '#tag0', '#tag1']) $(id).style.display = 'none';
    $('#app').style.gridTemplateRows = '1fr';
    resize();
    const o = demos[S.poster_demo || 0], d = o.d, L = d.extent[0];
    demos.forEach(x => { x.G.visible = false; }); MG.visible = false;
    frame(-1.42, 0.62, L * 0.6, L * 0.3, { x0: 0.03, x1: 0.97, y0: 0.3, y1: 0.9 }, 0.08);
    o.G.visible = true; o.G.position.set(0, 0, -d.floor); o.G.rotation.z = 0.16;
    const a = o.xr[0] + L * 0.36, b = o.xr[0] + L * 0.66;
    const su = o.scan.material.uniforms, tu = o.tmpl.material.uniforms;
    o.scan.visible = true; su.uXray.value = 0; su.uAlpha.value = 1; su.uPaint.value = 1; su.uSweep.value = a; su.uClip.value.set(-99, b); setBlend(o.scan.material);
    o.tmpl.visible = true; setState(o.tmpl, d.tag + '_fit', d.tag + '_fit'); tu.uOffA.value.set(0, 0, 0); tu.uOffB.value.set(0, 0, 0); tu.uMix.value = 0; tu.uAlpha.value = 1; tu.uClip.value.set(b, 99); setBlend(o.tmpl.material);
    traceMat.opacity = 1; o.traces.forEach(m => { m.visible = false; });
    o.dots.visible = o.rims.visible = o.bones.visible = true; poseSkeleton(o, () => 1, a, b);
    o.sh.material.opacity = 1;
    [[d.set === 'antscan' ? 'micro-CT scan' : 'source model', (o.xr[0] + a) / 2], ['joints and parts', (a + b) / 2], ['fitted model', (b + o.xr[1]) / 2]].forEach(([text, x]) => {
      const t = el('div', 'tag zone'); t.append(el('span', 'src', text)); stage.append(t);
      proj.set(x, 0, 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), o.G.rotation.z); place(t, proj.x, proj.y, 0); t.style.top = '89%';
    });
    renderer.render(scene, camera);
    document.title = 'poster ready';
  }

  /* ---------------------------------------------------------------- run */
  let T = 0, playing = !reduce, wasPlaying = false, dirty = true, last = performance.now();
  const bPlay = $('#b-play');
  function setPlaying(on) { playing = on; bPlay.textContent = on ? 'Pause' : 'Play'; bPlay.setAttribute('aria-pressed', on ? 'true' : 'false'); last = performance.now(); }
  function jump(t) { T = Math.max(0, Math.min(TOTAL - 0.001, t)); dirty = true; if (!reduce) setPlaying(true); }
  bPlay.addEventListener('click', () => setPlaying(!playing));
  function fromHash() {
    const id = location.hash.replace('#', ''), c = CH.find(x => x.id === id);
    if (c) { T = c.t0 + (reduce ? Math.min(c.t - 0.5, c.id === 'register' ? 11 : c.t * 0.75) : 0.001); dirty = true; }
  }
  addEventListener('hashchange', fromHash);
  addEventListener('keydown', e => {
    if (e.target.closest && e.target.closest('button, a, input') && e.key === ' ') return;
    if (e.key === ' ') { e.preventDefault(); setPlaying(!playing); }
    const { ci } = locate(T);
    if (e.key === 'ArrowRight') jump(CH[(ci + 1) % CH.length].t0 + 0.001);
    if (e.key === 'ArrowLeft') jump(CH[(ci + CH.length - 1) % CH.length].t0 + 0.001);
  });
  // drag to turn the ants
  let dragX = null;
  canvas.addEventListener('pointerdown', e => { dragX = e.clientX; canvas.classList.add('drag'); canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (dragX == null) return; userAz += (e.clientX - dragX) * 0.008; dragX = e.clientX; dirty = true; });
  const endDrag = () => { dragX = null; canvas.classList.remove('drag'); };
  canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
  // theme
  function retheme() { TOK = css(); const c = new THREE.Color(TOK.trace); traceMat.color.copy(c); boneMat.color.copy(c); ground.material.uniforms.uInk.value.copy(c); dirty = true; }
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', retheme);
  new MutationObserver(retheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  retheme();
  new ResizeObserver(resize).observe(stage);
  resize();

  if (POSTER) { if (document.fonts && document.fonts.ready) await document.fonts.ready; poster(); return; }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { capY1 = -1; mapBot = 0; mastY = -1; dirty = true; });   // the caption's height changes with the fonts
  if (reduce) { setPlaying(false); T = CH[3].t0 + 11; }
  fromHash();
  function tick(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (playing && about.classList.contains('gone')) { T += dt; if (T >= TOTAL) T -= TOTAL; dirty = true; }
    if (dirty) { dirty = false; apply(T); renderer.render(scene, camera); }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  self.__anim = { set: t => { T = t; setPlaying(false); apply(T); renderer.render(scene, camera); }, total: TOTAL, chapters: CH.map(c => [c.id, c.t0, c.t]) };
})();
