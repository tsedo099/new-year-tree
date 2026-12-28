/* Yuri’s New Year tree. Scroll to travel down it.
   1. page (countdown, dialog, copy)   2. scene   3. camera and animation */
(() => {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const COLORS = {
    room: '#a81129', night: '#2a0610',
    pineDark: '#04231c', pine: '#0f5a3c', pineTip: '#3f9a5f', snow: '#fdf3ee',
    linksy: '#7b3df5', nulmis: '#22b7ee', dragon: '#ffab14',
    gold: '#f4b64a', light: '#ffce7d',
  };
  let scene3d = null;            // set at the end, if WebGL works

  /* =========================================================
     1. PAGE
     ========================================================= */
  /* countdown to the next New Year in Ulaanbaatar (UTC+8) */
  const HOUR = 36e5;
  const ub = () => new Date(Date.now() + 8 * HOUR);
  const two = n => String(n).padStart(2, '0');
  let shownYear = 0;
  function tick() {
    const now = ub();
    const year = now.getUTCFullYear();
    const left = Math.max(0, Date.UTC(year + 1, 0, 1) - now.getTime());
    const s = Math.floor(left / 1000);
    $('[data-d]').textContent = Math.floor(s / 86400);
    $('[data-h]').textContent = two(Math.floor(s / 3600) % 24);
    $('[data-m]').textContent = two(Math.floor(s / 60) % 60);
    $('[data-s]').textContent = two(s % 60);
    if (year !== shownYear) {
      $('[data-year]').textContent = year + 1;
      // people hire for next year at the end of a year, and for this year the rest of the time
      $('[data-hire]').textContent = now.getUTCMonth() >= 9 ? year + 1 : year;
      $('[data-now]').textContent = year;
      if (shownYear && scene3d) scene3d.midnight();   // the page was open at midnight
      shownYear = year;
    }
  }
  tick();
  setInterval(tick, 1000);

  /* the small pictures choose what a bauble shows */
  const shown = { linksy: 'linksy-home', nulmis: 'nulmis-chat', dragon: 'dragon-menu' };
  $$('[data-picks]').forEach(group => {
    const id = group.dataset.picks;
    const buttons = $$('button', group);
    buttons.forEach(b => b.addEventListener('click', () => {
      buttons.forEach(o => o.setAttribute('aria-pressed', o === b));
      shown[id] = b.dataset.pic;
      if (scene3d) scene3d.show(id, b.dataset.pic);
    }));
  });

  /* full size */
  const zoom = $('[data-zoom]');
  function openPicture(id) {
    const small = $(`[data-pic="${shown[id]}"] img`);
    const big = $('img', zoom);
    big.src = small.getAttribute('src');
    big.alt = small.alt;
    zoom.showModal();
  }
  $$('[data-open]').forEach(b => b.addEventListener('click', () => openPicture(b.dataset.open)));
  zoom.addEventListener('click', () => zoom.close());

  /* room lights */
  const lamp = $('[data-lights]');
  lamp.addEventListener('click', () => {
    const off = lamp.getAttribute('aria-pressed') !== 'true';
    lamp.setAttribute('aria-pressed', off);
    if (scene3d) scene3d.night(off);
  });

  /* copy email */
  const copy = $('[data-copy]');
  const email = $('[data-email]').textContent.trim();
  const copyText = copy.textContent;
  let copyTimer;
  copy.addEventListener('click', async () => {
    let ok = true;
    try { await navigator.clipboard.writeText(email); } catch {
      const t = document.createElement('textarea');
      t.value = email;
      document.body.append(t);
      t.select();
      ok = document.execCommand('copy');
      t.remove();
      copy.focus({ preventScroll: true });
    }
    copy.textContent = ok ? 'Copied. Thank you!' : 'Select the address above';
    $('[data-status]').textContent = ok ? 'Email address copied' : 'Could not copy. Select the address above.';
    if (scene3d) scene3d.present();
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => { copy.textContent = copyText; }, 3200);
  });

  /* =========================================================
     2. SCENE
     ========================================================= */
  function build() {
    const T = window.THREE;
    const canvas = $('[data-scene]');
    const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(32, 1, 0.1, 160);
    const small = Math.min(innerWidth, innerHeight) < 560;

    // the same "random" tree on every visit
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const mix = (a, b, t) => a + (b - a) * t;
    const col = c => new T.Color(c);
    const dirOf = a => new T.Vector3(Math.sin(a), 0, Math.cos(a));

    const TOP = 16;
    const radiusAt = y => 0.3 + (TOP - y) * 0.31;
    const room = col(COLORS.room);
    const roomNight = col(COLORS.night);
    const fogColor = room.clone();
    scene.background = fogColor;
    scene.fog = new T.Fog(fogColor, 10, 40);

    const U = {                     // shared by the custom shaders
      uTime: { value: 0 }, uNight: { value: 0 }, uOn: { value: reduced ? 1 : 0 },
      uFog: { value: fogColor }, uNear: { value: 10 }, uFar: { value: 40 }, uPx: { value: 1 },
    };

    /* ---------- light ---------- */
    const key = new T.DirectionalLight('#fff1dc', 2.6);
    const keyDir = new T.Vector3(-0.55, 0.75, 0.6).normalize();
    scene.add(key, key.target);
    const fill = new T.HemisphereLight('#ffe9d6', '#7c1020', 0.9);
    scene.add(fill);

    /* what the shiny things reflect: a red room, a big window, a few lamps */
    function roomMap() {
      const s = new T.Scene();
      const box = new T.Mesh(new T.BoxGeometry(20, 14, 20), new T.MeshBasicMaterial({ color: '#8c0d22', side: T.BackSide }));
      s.add(box);
      const panel = (w, h, x, y, z, c, k) => {
        const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: col(c).multiplyScalar(k), side: T.DoubleSide }));
        m.position.set(x, y, z);
        m.lookAt(0, 0, 0);
        s.add(m);
      };
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) panel(2.7, 3.2, -6.4 + i * 2.9, 1.4 + j * 3.4, 8.4 - i * 0.5, '#fff6ea', 7);
      panel(1.1, 8, 8.6, 1.5, 4.5, '#ffe2ba', 5);
      panel(9, 2.4, 0, 6.8, -2, '#ffd9b0', 2.4);
      panel(20, 20, 0, -6.9, 0, '#f6dcd6', 0.55);
      for (let i = 0; i < 46; i++) {
        const a = rnd() * 6.283;
        panel(0.22, 0.22, Math.sin(a) * 9, -4 + rnd() * 9, Math.cos(a) * 9, '#ffc46b', 26);
      }
      const p = new T.PMREMGenerator(renderer);
      const t = p.fromScene(s, 0.012).texture;
      p.dispose();
      return t;
    }
    scene.environment = roomMap();

    /* ---------- the tree: one fir sprig, drawn many times ---------- */
    function sprig() {
      const pos = [], nor = [], tip = [], along = [];
      const up = new T.Vector3(0, 1, 0);
      const tri = (a, b, c, n, ta, tb, tc, al) => {
        pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
        for (let i = 0; i < 3; i++) { nor.push(n.x, n.y, n.z); along.push(al); }
        tip.push(ta, tb, tc);
      };
      const twig = (from, dir, len, count, al0, al1) => {
        const side = new T.Vector3().crossVectors(dir, up).normalize();
        const lift = new T.Vector3().crossVectors(side, dir).normalize();
        const at = f => from.clone().addScaledVector(dir, len * f).add(new T.Vector3(0, -0.10 * len * f * f, 0));
        const w = 0.014;
        tri(at(0).addScaledVector(side, w), at(0).addScaledVector(side, -w), at(1), up, -1, -1, -1, al0);
        for (let i = 0; i < count; i++) {
          const f = (i + rnd() * 0.6) / count;
          const p = at(f);
          const roll = (i % 2 ? 1 : -1) * (0.15 + rnd() * 1.15) + (rnd() < 0.24 ? Math.PI / 2 : 0);
          const out = side.clone().multiplyScalar(Math.cos(roll) * (i % 2 ? 1 : -1)).addScaledVector(lift, Math.abs(Math.sin(roll)) * 0.9);
          const d = dir.clone().multiplyScalar(0.72 + f * 0.5).add(out).normalize();
          const L = (0.15 + rnd() * 0.06) * (1 - f * 0.25);
          const end = p.clone().addScaledVector(d, L);
          const flat = new T.Vector3().crossVectors(d, lift).normalize().multiplyScalar(0.0085);
          const n = lift.clone().multiplyScalar(0.7).add(out.multiplyScalar(0.75)).add(up.clone().multiplyScalar(0.25)).normalize();
          tri(p.clone().add(flat), p.clone().sub(flat), end, n, 0, 0, 1, mix(al0, al1, f));
          const mid = p.clone().lerp(end, 0.4).addScaledVector(lift, 0.012);
          tri(p.clone().addScaledVector(lift, 0.006), mid, end, n, 0, 0.4, 1, mix(al0, al1, f));
        }
      };
      const main = new T.Vector3(1, 0, 0);
      twig(new T.Vector3(), main, 1, small ? 44 : 62, 0, 1);
      for (let k = 0; k < 5; k++) {
        const f = 0.14 + k * 0.165;
        for (const s of [1, -1]) {
          const a = s * (0.82 - k * 0.05 + rnd() * 0.12);
          twig(new T.Vector3(f, -0.1 * f * f, 0), new T.Vector3(Math.cos(a), 0.05, Math.sin(a)).normalize(), 0.56 * (1 - k * 0.13), Math.round((small ? 17 : 25) * (1 - k * 0.11)), f, mix(f, 1, 0.8));
        }
      }
      const g = new T.InstancedBufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
      g.setAttribute('aTip', new T.Float32BufferAttribute(tip, 1));
      g.setAttribute('aAlong', new T.Float32BufferAttribute(along, 1));
      return g;
    }

    const FOG = `
      uniform vec3 uFog; uniform float uNear, uFar;
      vec3 fogged(vec3 c, float d) { return mix(c, uFog, smoothstep(uNear, uFar, d)); }`;

    const COUNT = small ? 760 : 1180;
    const treeMat = new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { ...U, uKey: { value: keyDir }, uDark: { value: col(COLORS.pineDark) }, uMid: { value: col(COLORS.pine) }, uTipC: { value: col(COLORS.pineTip) }, uSnow: { value: col(COLORS.snow) } },
      vertexShader: `
        attribute float aTip, aAlong, aSeed;
        uniform float uTime;
        varying vec3 vN; varying float vTip, vAlong, vSeed, vOut, vD, vY;
        void main() {
          vec4 w = instanceMatrix * vec4(position, 1.0);
          w.xyz += vec3(sin(uTime * .9 + w.y * 1.7 + aSeed * 9.), sin(uTime * 1.2 + aSeed * 30.) * .7, cos(uTime * .8 + w.x + aSeed * 7.)) * .014 * aAlong;
          vN = normalize(mat3(instanceMatrix) * normal);
          vOut = length(w.xz) / (.3 + (${TOP}.0 - w.y) * .31);
          vTip = aTip; vAlong = aAlong; vSeed = aSeed; vY = w.y;
          vec4 v = viewMatrix * w;
          vD = -v.z;
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: `
        uniform vec3 uKey, uDark, uMid, uTipC, uSnow; uniform float uNight, uOn;
        varying vec3 vN; varying float vTip, vAlong, vSeed, vOut, vD, vY;
        ${FOG}
        void main() {
          vec3 n = normalize(vN);
          float key = max(dot(n, uKey) * .6 + .4, 0.);
          float open = smoothstep(.42, 1.04, vOut);
          vec3 base = mix(uDark, uMid, .25 + .75 * max(vTip, 0.));
          base = mix(base, uTipC, max(vTip, 0.) * vAlong * (.25 + .45 * vSeed));
          if (vTip < 0.) base = vec3(.09, .045, .025);
          float room = mix(1., .16, uNight);
          vec3 c = base * (key * 1.9 + .22) * room;
          c += base * vec3(1., .3, .24) * .5 * (1. - n.y) * room;
          c += (base * 2.2 + vec3(.02, .008, .0)) * vec3(1., .66, .26) * uOn * (.28 + .3 * uNight) * smoothstep(.4, .9, vOut);
          float snow = smoothstep(.62, 1.05, n.y + vSeed * .42 - .1) * smoothstep(.35, .85, vAlong) * smoothstep(-.1, .5, vTip);
          vec3 sc = uSnow * (.42 + key * .62) * mix(1., .2, uNight) + vec3(1., .62, .3) * uOn * .1;
          c = mix(c, sc, snow * .78);
          c *= mix(.1, 1., open);
          gl_FragColor = vec4(fogged(c, vD), 1.);
          #include <colorspace_fragment>
        }`,
    });
    const sprigGeo = sprig();
    const seeds = new Float32Array(COUNT);
    const tree = new T.InstancedMesh(sprigGeo, treeMat, COUNT);
    {
      const o = new T.Object3D();
      o.rotation.order = 'YZX';
      for (let i = 0; i < COUNT; i++) {
        const t = Math.pow((i + 0.5) / COUNT, 0.56);
        const y0 = mix(TOP - 0.35, 1.0, t);
        const y = y0 + 0.2 * Math.sin(y0 * 3.4);
        const R = radiusAt(y) * (1 + 0.05 * Math.sin(y0 * 3.4 + 1.2));
        const a = i * 2.399963 + rnd() * 0.5;
        const size = mix(0.72, 1.95, Math.pow(t, 0.8)) * (0.85 + rnd() * 0.3);
        const inner = Math.max(0, R - size * (0.72 + (rnd() < 0.3 ? 0.55 : 0)));
        o.position.set(Math.sin(a) * inner, y, Math.cos(a) * inner);
        o.rotation.set((rnd() - 0.5) * 0.9, a - Math.PI / 2, mix(1.05, -0.32, Math.min(1, t * 1.45)) + (rnd() - 0.5) * 0.3);
        o.scale.setScalar(size);
        o.updateMatrix();
        tree.setMatrixAt(i, o.matrix);
        seeds[i] = rnd();
      }
      sprigGeo.setAttribute('aSeed', new T.InstancedBufferAttribute(seeds, 1));
      tree.frustumCulled = false;
      scene.add(tree);
    }
    const trunk = new T.Mesh(new T.CylinderGeometry(0.06, 0.5, TOP, 12), new T.MeshBasicMaterial({ color: '#1a0c08', toneMapped: false }));
    trunk.position.y = TOP / 2 - 0.4;
    const heart = new T.Mesh(new T.ConeGeometry(2.7, TOP - 2.2, 40, 1, true), new T.MeshBasicMaterial({ color: '#04190f', toneMapped: false }));
    heart.position.y = 1.5 + (TOP - 2.2) / 2;
    scene.add(trunk, heart);

    /* ---------- soft round sprite ---------- */
    const glowTex = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d');
      const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      r.addColorStop(0, 'rgba(255,255,255,1)');
      r.addColorStop(0.12, 'rgba(255,255,255,.75)');
      r.addColorStop(0.35, 'rgba(255,255,255,.17)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, 128, 128);
      return new T.CanvasTexture(c);
    })();

    /* ---------- string lights ---------- */
    const LIGHTS = small ? 210 : 330;
    {
      const p = new Float32Array(LIGHTS * 3), s = new Float32Array(LIGHTS);
      for (let i = 0; i < LIGHTS; i++) {
        const t = Math.pow((i + 0.5) / LIGHTS, 0.6);
        const y = mix(TOP - 0.5, 1.1, t);
        const a = Math.pow(t, 1.1) * 62 + rnd() * 0.12;
        const R = radiusAt(y) * (0.95 + rnd() * 0.1);
        p.set([Math.sin(a) * R, y + (rnd() - 0.5) * 0.3, Math.cos(a) * R], i * 3);
        s[i] = rnd();
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(p, 3));
      g.setAttribute('aSeed', new T.BufferAttribute(s, 1));
      const m = new T.ShaderMaterial({
        transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
        uniforms: { ...U, uTex: { value: glowTex }, uC: { value: col(COLORS.light) } },
        vertexShader: `
          attribute float aSeed; uniform float uTime, uOn, uPx, uNight; varying float vA; varying float vD;
          void main() {
            vec4 v = viewMatrix * vec4(position, 1.0);
            v.z += .22;
            float on = smoothstep(0., .12, uOn * 1.12 - position.y / ${TOP}.0);
            vA = on * (.62 + .38 * sin(uTime * (1. + aSeed * 2.2) + aSeed * 40.));
            vD = -v.z;
            gl_Position = projectionMatrix * v;
            gl_PointSize = uPx * (.62 + .3 * uNight) * (.8 + aSeed * .5) / vD;
          }`,
        fragmentShader: `
          uniform sampler2D uTex; uniform vec3 uC; varying float vA; varying float vD;
          void main() {
            float a = texture2D(uTex, gl_PointCoord).a;
            gl_FragColor = vec4(mix(vec3(1., .7, .27), vec3(1., .97, .86), smoothstep(.35, .9, a)), 1.) * a * vA;
            gl_FragColor.a *= .72;
          }`,
      });
      const pts = new T.Points(g, m);
      pts.frustumCulled = false;
      pts.renderOrder = 3;
      scene.add(pts);
    }

    /* ---------- the star ---------- */
    const star = new T.Group();
    {
      const front = [], P = [];
      for (let i = 0; i < 10; i++) {
        const a = i * Math.PI / 5, r = i % 2 ? 0.4 : 0.98;
        P.push([Math.sin(a) * r, Math.cos(a) * r, 0]);
      }
      for (let i = 0; i < 10; i++) {
        const a = P[i], b = P[(i + 1) % 10];
        front.push(0, 0, 0.3, ...b, ...a, 0, 0, -0.3, ...a, ...b);
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(front, 3));
      g.computeVertexNormals();
      const m = new T.Mesh(g, new T.MeshPhysicalMaterial({ color: '#ffc252', metalness: 1, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1, emissive: '#ff9d2e', emissiveIntensity: 0.35, side: T.DoubleSide, envMapIntensity: 1.5 }));
      star.add(m);
      star.position.y = TOP + 0.95;
      scene.add(star);
    }
    const starGlow = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color: '#ffb54d', depthWrite: false, transparent: true, fog: false, opacity: 0, toneMapped: false }));
    starGlow.scale.setScalar(7.5);
    starGlow.position.set(0, TOP + 0.95, 0);
    scene.add(starGlow);

    /* ---------- where the camera stops ----------
       cam: angle around the tree, side: -1 subject left of the text, 1 right */
    const STOPS = {
      top: { cam: 0.35, y: 8.9, dist: 37, side: 0.42 },
      linksy: { cam: 1.5, y: 12.0, dist: 5.6, side: 0.4 },
      nulmis: { cam: -0.9, y: 9.2, dist: 5.6, side: -0.42 },
      dragon: { cam: 1.38, y: 6.4, dist: 5.6, side: 0.4 },
      about: { cam: -0.72, y: 3.95, dist: 6.3, side: -0.48 },
      contact: { cam: 0.917, y: 2.0, dist: 14.5, side: 0.55 },
    };

    /* ---------- project baubles ---------- */
    const capMat = new T.MeshStandardMaterial({ color: '#ffcf73', metalness: 1, roughness: 0.28 });
    const pictures = {};
    const loader = new T.TextureLoader();
    const picture = name => pictures[name] || (pictures[name] = (() => {
      const t = loader.load(window.PICTURES[name], () => { needs = true; });
      t.colorSpace = T.SRGBColorSpace;
      t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      return t;
    })());
    let needs = true;
    const aspectOf = name => (/phone/.test(name) ? 420 / 909 : 1.6);

    function hang(id, r) {
      const s = STOPS[id];
      const a = s.cam - Math.sign(s.side) * (id === 'about' ? 0.66 : 0.62);
      const out = radiusAt(s.y) + (id === 'about' ? 1.0 : 0.5);
      const pivot = new T.Group();                       // the knot on the branch
      const body = dirOf(a).multiplyScalar(out).setY(s.y);
      pivot.position.copy(body).y += r + 0.75;
      pivot.userData = { id, home: body, drop: r + 0.75, ax: 0, az: 0, vx: 0, vz: 0, r };
      const string = new T.Mesh(new T.CylinderGeometry(0.011, 0.011, 0.75, 6), capMat);
      string.position.y = -0.34;
      pivot.add(string);
      scene.add(pivot);
      return pivot;
    }

    function bauble(id) {
      const r = 0.86;
      const pivot = hang(id, r);
      const own = { uA: { value: picture(shown[id]) }, uB: { value: picture(shown[id]) }, uMix: { value: 0 }, uAsp: { value: new T.Vector2(1.6, 1.6) } };
      const mat = new T.MeshPhysicalMaterial({ color: COLORS[id], metalness: 1, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.25, emissive: COLORS[id], emissiveIntensity: { linksy: 0.12, nulmis: 0.3, dragon: 0.22 }[id] });
      mat.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, own);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMid;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMid = (modelViewMatrix * vec4(0., 0., 0., 1.)).xyz;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
            varying vec3 vMid; uniform sampler2D uA, uB; uniform float uMix; uniform vec2 uAsp;
            // a flat screen, bent the way a round mirror bends it
            vec4 screen(sampler2D t, vec2 p, float asp) {
              vec2 half_ = asp > 1. ? vec2(.80, .80 / asp) : vec2(.80 * asp, .80);
              vec2 q = p * (1. + .3 * dot(p, p)) / 1.17 / half_;
              vec2 d = abs(q * half_) - half_ + .06;
              float m = 1. - smoothstep(.05, .065, length(max(d, 0.)));
              return vec4(texture2D(t, q * .5 + .5).rgb, m);
            }`)
          .replace('#include <color_fragment>', `#include <color_fragment>
            vec3 F = normalize(-vMid); vec3 Rr = normalize(cross(vec3(0., 1., 0.), F)); vec3 Uu = cross(F, Rr);
            vec3 nn = normalize(vNormal);
            vec2 pp = vec2(dot(nn, Rr), dot(nn, Uu));
            vec4 pic = mix(screen(uA, pp, uAsp.x), screen(uB, pp, uAsp.y), uMix);
            pic.a *= step(0., dot(nn, F));
            diffuseColor.rgb *= 1. - pic.a * .93;`)
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = totalEmissiveRadiance * (1. - pic.a) + pic.rgb * pic.a * 1.25;');
      };
      const ball = new T.Mesh(new T.SphereGeometry(r, 72, 48), mat);
      ball.position.y = -(r + 0.75);
      const cap = new T.Mesh(new T.CylinderGeometry(0.15, 0.17, 0.15, 24), capMat);
      cap.position.y = -0.75 + 0.03;
      const ring = new T.Mesh(new T.TorusGeometry(0.075, 0.018, 10, 24), capMat);
      ring.position.y = -0.75 + 0.15;
      pivot.add(ball, cap, ring);
      Object.assign(pivot.userData, { own, ball });
      return pivot;
    }
    const hung = [bauble('linksy'), bauble('nulmis'), bauble('dragon')];

    /* ---------- the photo card ---------- */
    {
      const w = 1.95;
      const pivot = hang('about', w / 2);
      const card = new T.Group();
      card.position.y = -(w / 2 + 0.75);
      const paper = new T.Mesh(new T.BoxGeometry(w, w * 1.13, 0.035), new T.MeshStandardMaterial({ color: '#fff6ea', roughness: 0.8, envMapIntensity: 0.65 }));
      paper.position.y = -0.09;
      const photo = new T.Mesh(new T.PlaneGeometry(w * 0.88, w * 0.88), new T.MeshBasicMaterial({ map: picture('dusk'), toneMapped: false }));
      photo.position.set(0, 0.025, 0.02);
      card.add(paper, photo);
      card.rotation.y = STOPS.about.cam;
      pivot.add(card);
      pivot.userData.photo = true;
      hung.push(pivot);
    }

    /* ---------- small ornaments ---------- */
    {
      const kinds = [['#ffc152', 0.18], ['#d3122f', 0.12], ['#fff0dc', 0.3], ['#ff8f7a', 0.22], ['#7a0c22', 0.42]];
      const n = small ? 90 : 135;
      const g = new T.SphereGeometry(1, 28, 20);
      const capG = new T.CylinderGeometry(0.2, 0.22, 0.2, 12);
      const o = new T.Object3D();
      const caps = new T.InstancedMesh(capG, capMat, n);
      const spots = kinds.map(() => []);
      let c = 0;
      for (let i = 0; i < n; i++) {
        let y, a, R, p, tries = 0;
        do {
          const t = Math.sqrt((i + rnd()) / n);
          y = mix(TOP - 1.4, 1.2, t);
          a = i * 2.399963 + rnd() * 1.2 + tries;
          R = radiusAt(y) + 0.06;
          p = dirOf(a).multiplyScalar(R).setY(y);
        } while (++tries < 9 && hung.some(h => h.userData.home.distanceTo(p) < 1.75));
        const s = mix(0.15, 0.3, Math.min(1, (TOP - y) / 11)) * (0.8 + rnd() * 0.45);
        o.position.copy(p);
        o.scale.setScalar(s);
        o.rotation.set(0, 0, 0);
        o.updateMatrix();
        spots[i % kinds.length].push(o.matrix.clone());
        o.position.y += s;
        o.updateMatrix();
        caps.setMatrixAt(c++, o.matrix);
      }
      kinds.forEach(([color, rough], k) => {
        const m = new T.InstancedMesh(g, new T.MeshPhysicalMaterial({ color, metalness: k === 2 ? 0.25 : 1, roughness: rough, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.15 }), spots[k].length);
        spots[k].forEach((mm, i) => m.setMatrixAt(i, mm));
        m.frustumCulled = false;
        scene.add(m);
      });
      caps.frustumCulled = false;
      scene.add(caps);
    }

    /* ---------- snow on the floor, and presents ---------- */
    {
      const g = new T.CircleGeometry(60, 96, 0, Math.PI * 2);
      const ring = new T.RingGeometry(0.01, 60, 96, 60);
      g.dispose();
      const p = ring.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getY(i), r = Math.hypot(x, z);
        const h = 0.55 * Math.exp(-r * r / 30) + 0.16 * Math.sin(x * 0.55 + 1) * Math.cos(z * 0.47) + 0.06 * Math.sin(x * 1.7 + z);
        p.setXYZ(i, x, h - 0.55, -z);
      }
      ring.computeVertexNormals();
      const m = new T.Mesh(ring, new T.ShaderMaterial({
        uniforms: { ...U, uSnow: { value: col('#fff3ee') }, uKey: treeMat.uniforms.uKey },
        vertexShader: `varying vec3 vP, vN; varying float vD;
          void main() { vP = position; vN = normal; vec4 v = viewMatrix * vec4(position, 1.); vD = -v.z; gl_Position = projectionMatrix * v; }`,
        fragmentShader: `
          uniform vec3 uSnow, uKey; uniform float uNight, uOn; varying vec3 vP, vN; varying float vD;
          ${FOG}
          void main() {
            float r = length(vP.xz), a = atan(vP.z, vP.x);
            float edge = 7.1 + .45 * sin(a * 5. + 1.) + .25 * sin(a * 11.);
            float snow = 1. - smoothstep(edge - 1.7, edge + .5, r);
            float shade = smoothstep(1.6, 6.4, r);                                    // shadow under the branches
            vec3 c = uSnow * (.5 + .5 * max(dot(normalize(vN), uKey), 0.)) * mix(vec3(.34, .12, .15), vec3(1.), shade);
            c = c * mix(1., .16, uNight) + vec3(1., .55, .2) * uOn * (.05 + .1 * uNight) * (1. - smoothstep(3., 7., r));
            vec3 floor_ = uFog * mix(.8, 1., smoothstep(6., 16., r));
            gl_FragColor = vec4(fogged(mix(floor_, c, snow), vD), 1.);
            #include <colorspace_fragment>
          }`,
      }));
      scene.add(m);
    }
    const loop = new T.TorusGeometry(0.16, 0.045, 8, 28);
    function present(w, h, d, paper, ribbon) {
      const box = new T.Group();
      const pm = new T.MeshPhysicalMaterial({ color: paper, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.3, envMapIntensity: 0.8 });
      const rm = new T.MeshPhysicalMaterial({ color: ribbon, roughness: 0.24, metalness: 0.35, clearcoat: 0.6, envMapIntensity: 1.1 });
      const part = (g, m, x, y, z, to = box) => { const q = new T.Mesh(g, m); q.position.set(x, y, z); to.add(q); return q; };
      part(new T.BoxGeometry(w, h, d), pm, 0, h / 2, 0);
      part(new T.BoxGeometry(w * 0.16, h + 0.01, d + 0.02), rm, 0, h / 2, 0);
      part(new T.BoxGeometry(w + 0.02, h + 0.01, d * 0.16), rm, 0, h / 2, 0);
      const lid = new T.Group();
      lid.position.y = h;
      box.add(lid);
      part(new T.BoxGeometry(w * 1.07, h * 0.2, d * 1.07), pm, 0, 0, 0, lid);
      part(new T.BoxGeometry(w * 0.17, h * 0.21, d * 1.09), rm, 0, 0.002, 0, lid);
      part(new T.BoxGeometry(w * 1.09, h * 0.21, d * 0.17), rm, 0, 0.002, 0, lid);
      const k = Math.min(w, d) * 1.15;
      for (const s of [-1, 1]) for (const turn of [0.5, -0.9]) {
        const l = part(loop, rm, s * 0.15 * k, h * 0.1 + 0.13 * k, 0, lid);
        l.scale.set(k * 1.15, k * 0.72, k * 1.9);
        l.rotation.set(0, turn * s, s * 0.5);
      }
      part(new T.SphereGeometry(0.085 * k, 14, 10), rm, 0, h * 0.1 + 0.08 * k, 0, lid);
      box.userData = { lid, h, pop: 0, v: 0 };
      return box;
    }
    let gift;
    {
      const base = STOPS.contact.cam;
      const put = (g, da, r, turn, lift = 0) => { g.position.copy(dirOf(base + da).multiplyScalar(r)).setY(-0.36 + lift); g.rotation.y = base + turn; scene.add(g); return g; };
      gift = put(present(1.7, 1.25, 1.7, '#fff3e0', '#d3122f'), -0.06, 6.0, 0.35);
      put(present(1.25, 0.95, 1.25, COLORS.linksy, '#ffd27a'), 0.24, 5.7, -0.4);
      put(present(1.5, 0.7, 1.1, '#0f6b48', '#fff0d8'), -0.3, 5.7, 0.1);
      put(present(0.95, 1.25, 0.95, COLORS.dragon, '#a81129'), 0.42, 4.9, 0.6);
      put(present(0.8, 0.6, 0.8, COLORS.nulmis, '#fff4e3'), -0.24, 6.9, -0.7);
      for (let i = 0; i < 5; i++) put(present(1 + rnd() * 0.5, 0.7 + rnd() * 0.5, 1 + rnd() * 0.4, ['#fff3e0', COLORS.linksy, '#0f6b48', COLORS.dragon, '#d3122f'][i], ['#d3122f', '#fff4e3', '#ffd27a', '#fff4e3', '#ffd27a'][i]), [1.5, 2.2, 3.0, 3.7, 4.5][i], i === 4 ? 4.9 : 5 + rnd(), rnd() * 2);
    }

    // inside the big present: warm light, hidden until the lid is off
    {
      const g = gift.userData;
      const inside = new T.Mesh(new T.PlaneGeometry(1.52, 1.52), new T.MeshBasicMaterial({ color: '#ffc861', toneMapped: false }));
      inside.rotation.x = -Math.PI / 2;
      inside.position.y = g.h + 0.012;
      const shine = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color: '#ffc861', transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
      shine.position.y = g.h + 0.35;
      shine.scale.setScalar(3.4);
      gift.add(inside, shine);
      g.shine = shine;
      // where the lid lands: on the snow, in front and to the right
      g.land = gift.worldToLocal(dirOf(STOPS.contact.cam + 0.13).multiplyScalar(7.9).setY(-0.22));
    }

    /* ---------- paper confetti from the present ---------- */
    const PAPER = 260;
    const paper = new T.InstancedMesh(new T.PlaneGeometry(0.12, 0.19), new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 0.45, envMapIntensity: 1.3 }), PAPER);
    const bits = Array.from({ length: PAPER }, (_, i) => {
      paper.setColorAt(i, col(['#ffd27a', '#ffffff', '#ff4d5e', COLORS.linksy, COLORS.nulmis, COLORS.dragon][i % 6]));
      return { p: new T.Vector3(), v: new T.Vector3(), r: new T.Euler(), w: new T.Vector3() };
    });
    paper.frustumCulled = false;
    paper.visible = false;
    scene.add(paper);
    let paperAge = 0;
    const dummy = new T.Object3D();
    function throwPaper() {
      if (reduced) return;
      const front = dirOf(STOPS.contact.cam);
      for (const b of bits) {
        const a = Math.random() * 6.283, out = Math.random() * 3.6;
        b.p.copy(gift.position).setY(gift.position.y + gift.userData.h);
        b.v.set(Math.cos(a) * out, 6 + Math.random() * 6.5, Math.sin(a) * out).addScaledVector(front, 1.6);
        b.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        b.w.set(Math.random() * 14 - 7, Math.random() * 14 - 7, Math.random() * 8 - 4);
      }
      paperAge = 0;
      paper.visible = true;
    }
    function stepPaper(dt) {
      if (!paper.visible) return;
      paperAge += dt;
      const drag = Math.exp(-dt * 1.7), size = 1 - T.MathUtils.smoothstep(paperAge, 7, 8.5);
      bits.forEach((b, i) => {
        if (b.p.y > -0.3 || b.v.y > 0) {
          b.v.multiplyScalar(drag);
          b.v.y -= 4.4 * dt;
          b.p.addScaledVector(b.v, dt);
          b.r.x += b.w.x * dt; b.r.y += b.w.y * dt; b.r.z += b.w.z * dt;
        } else { b.p.y = -0.3; b.r.x = -Math.PI / 2; b.r.y = 0; }      // lies flat on the snow
        dummy.position.copy(b.p);
        dummy.rotation.copy(b.r);
        dummy.scale.setScalar(Math.max(0.001, size));
        dummy.updateMatrix();
        paper.setMatrixAt(i, dummy.matrix);
      });
      paper.instanceMatrix.needsUpdate = true;
      if (size <= 0) paper.visible = false;
    }

    /* ---------- falling snow ---------- */
    const flakes = small ? 420 : 900;
    {
      const p = new Float32Array(flakes * 3), s = new Float32Array(flakes);
      for (let i = 0; i < flakes; i++) { p.set([rnd(), rnd(), rnd()], i * 3); s[i] = rnd(); }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(p, 3));
      g.setAttribute('aSeed', new T.BufferAttribute(s, 1));
      const m = new T.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { ...U, uTex: { value: glowTex }, uBox: { value: new T.Vector3(24, 18, 24) }, uCam: { value: camera.position } },
        vertexShader: `
          attribute float aSeed; uniform float uTime, uPx; uniform vec3 uBox, uCam; varying float vA;
          void main() {
            vec3 w = position * uBox;
            w.y -= uTime * (.35 + aSeed * .5);
            w.x += sin(uTime * .5 + aSeed * 30.) * .5;
            w = mod(w - uCam + uBox * .5, uBox) - uBox * .5 + uCam;      // a box of snow that follows the camera
            vec4 v = viewMatrix * vec4(w, 1.);
            float d = -v.z;
            vA = smoothstep(.8, 2.6, d) * (1. - smoothstep(9., 12., d)) * (.45 + .5 * aSeed);
            gl_Position = projectionMatrix * v;
            gl_PointSize = uPx * (.05 + .06 * aSeed) / max(d, .5);
          }`,
        fragmentShader: `
          uniform float uNight; varying float vA;
          void main() {
            float a = smoothstep(.5, .12, length(gl_PointCoord - .5)) * vA * mix(1., .55, uNight);
            if (a < .01) discard;
            gl_FragColor = vec4(1., .97, .95, a);
          }`,
      });
      const pts = new T.Points(g, m);
      pts.frustumCulled = false;
      pts.renderOrder = 5;
      if (!reduced) scene.add(pts);
    }

    /* ---------- fireworks ---------- */
    const SPARKS = 2600;
    const sp = { p: new Float32Array(SPARKS * 3), v: new Float32Array(SPARKS * 3), c: new Float32Array(SPARKS * 3), life: new Float32Array(SPARKS), max: new Float32Array(SPARKS), g: new Float32Array(SPARKS), next: 0 };
    const spGeo = new T.BufferGeometry();
    spGeo.setAttribute('position', new T.BufferAttribute(sp.p, 3));
    spGeo.setAttribute('aC', new T.BufferAttribute(sp.c, 3));
    const spA = new Float32Array(SPARKS);
    spGeo.setAttribute('aA', new T.BufferAttribute(spA, 1));
    const spMat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
      uniforms: { ...U, uTex: { value: glowTex } },
      vertexShader: `attribute vec3 aC; attribute float aA; uniform float uPx; varying vec3 vC; varying float vA;
        void main() { vec4 v = viewMatrix * vec4(position, 1.); vC = aC; vA = aA; gl_Position = projectionMatrix * v; gl_PointSize = uPx * (aA > 0. ? .16 : 0.) / -v.z * (1. + -v.z * .035); }`,
      fragmentShader: `uniform sampler2D uTex; varying vec3 vC; varying float vA;
        void main() { float a = texture2D(uTex, gl_PointCoord).a * vA; if (a < .004) discard; gl_FragColor = vec4(mix(vC, vec3(1., .98, .92), smoothstep(.45, .9, a)), 1.) * min(1., a * 1.4); }`,
    });
    const sparks = new T.Points(spGeo, spMat);
    sparks.frustumCulled = false;
    sparks.renderOrder = 4;
    scene.add(sparks);
    // every spark drags a thin tail
    const tailP = new Float32Array(SPARKS * 6), tailC = new Float32Array(SPARKS * 8);
    const tailGeo = new T.BufferGeometry();
    tailGeo.setAttribute('position', new T.BufferAttribute(tailP, 3));
    tailGeo.setAttribute('color', new T.BufferAttribute(tailC, 4));
    const tails = new T.LineSegments(tailGeo, new T.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    tails.frustumCulled = false;
    tails.renderOrder = 4;
    scene.add(tails);
    const tmp = new T.Vector3();
    function burst(at, colors, n, speed, gravity, life) {
      if (reduced) return;
      for (let i = 0; i < n; i++) {
        const k = sp.next = (sp.next + 1) % SPARKS;
        tmp.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.75 + Math.random() * 0.35) * (Math.random() < 0.25 ? 0.55 : 1));
        sp.p.set([at.x, at.y, at.z], k * 3);
        sp.v.set([tmp.x, tmp.y, tmp.z], k * 3);
        const c = col(colors[i % colors.length]).convertLinearToSRGB();
        sp.c.set([c.r, c.g, c.b], k * 3);
        sp.life[k] = sp.max[k] = life * (0.7 + Math.random() * 0.5);
        sp.g[k] = gravity;
      }
    }
    function stepSparks(dt) {
      const drag = Math.exp(-dt * 1.5);
      for (let k = 0; k < SPARKS; k++) {
        if (sp.life[k] <= 0) { spA[k] = 0; tailC[k * 8 + 3] = 0; continue; }
        sp.life[k] -= dt;
        const j = k * 3;
        sp.v[j] *= drag; sp.v[j + 1] = sp.v[j + 1] * drag - sp.g[k] * dt; sp.v[j + 2] *= drag;
        sp.p[j] += sp.v[j] * dt; sp.p[j + 1] += sp.v[j + 1] * dt; sp.p[j + 2] += sp.v[j + 2] * dt;
        const l = Math.max(0, sp.life[k] / sp.max[k]);
        spA[k] = l * l * (l < 0.5 ? 0.55 + Math.random() * 0.6 : 1);
        const m = k * 6, q = k * 8, len = 0.16;
        for (let a = 0; a < 3; a++) {
          tailP[m + a] = sp.p[j + a];
          tailP[m + 3 + a] = sp.p[j + a] - sp.v[j + a] * len;
          tailC[q + a] = tailC[q + 4 + a] = Math.pow(sp.c[j + a], 2.2);
        }
        tailC[q + 3] = Math.max(0, l) * 0.85;
      }
      tailGeo.attributes.position.needsUpdate = tailGeo.attributes.color.needsUpdate = true;
      spGeo.attributes.position.needsUpdate = spGeo.attributes.aA.needsUpdate = spGeo.attributes.aC.needsUpdate = true;
    }
    const PALETTES = [['#ffcf70', '#fff0cf'], ['#ffffff', '#ffd27a'], ['#ffb27a', '#ffe9c4'], ['#b48bff', '#ffd2f3'], ['#6fd6ff', '#e2fbff']];   // the last two only show well in the dark
    const ray = new T.Raycaster();
    const ndc = new T.Vector2();
    function firework(x, y, far) {           // x and y in screen units, -1 to 1
      camera.updateMatrixWorld();
      ray.setFromCamera(ndc.set(x, y), camera);
      const at = ray.ray.at(far, new T.Vector3());
      const k = far / 38;
      burst(at, PALETTES[Math.floor(Math.random() * (dark > 0.5 ? 5 : 3))], small ? 130 : 220, 8.5 * k, 2.2 * k, 1.9);
    }

    /* =======================================================
       3. CAMERA AND ANIMATION
       ======================================================= */
    const order = $$('[data-sec]').map(el => ({ el, id: el.dataset.sec, from: 0, to: 0 }));
    let W = 1, H = 1, narrow = false, ratio = Math.min(devicePixelRatio || 1, small ? 1.6 : 1.75);
    function resize() {
      W = innerWidth;
      H = canvas.clientHeight || innerHeight;
      narrow = W <= 860;
      renderer.setPixelRatio(ratio);
      renderer.setSize(W, H, false);
      camera.aspect = W / H;
      for (const o of order) {
        const top = o.el.getBoundingClientRect().top + scrollY;
        o.from = top;
        o.to = top + Math.max(0, o.el.offsetHeight - innerHeight);
      }
      fadeText();
      needs = true;
    }
    // the text is only there while the camera stands still, so it never runs over the tree
    function fadeText() {
      for (const o of order) {
        const away = Math.max(o.from - scrollY, scrollY - o.to, 0) / innerHeight;
        const a = 1 - T.MathUtils.smoothstep(away, 0.06, 0.4);
        const box = o.el.querySelector('.in');
        box.style.opacity = a;
        box.classList.toggle('away', a < 0.3);
      }
    }
    // Tab key: go all the way to the section that holds the focused link
    document.addEventListener('focusin', e => {
      const o = order.find(q => q.el.contains(e.target));
      if (o && (scrollY < o.from - 2 || scrollY > o.to + 2)) o.el.scrollIntoView();
    });
    const targetOf = id => {
      const s = STOPS[id];
      if (id === 'top') return new T.Vector3(0, s.y, 0);
      if (id === 'contact') return dirOf(s.cam).multiplyScalar(4.6).setY(s.y);
      return hung.find(h => h.userData.id === id).userData.home.clone();
    };
    const stops = order.map(o => ({ ...STOPS[o.id], at: targetOf(o.id) }));
    const ease = t => t * t * t * (t * (t * 6 - 15) + 10);
    const view = { at: new T.Vector3(), cam: 0, dist: 30, side: 0, lift: 0 };
    let place = 0;                           // 0 = first section, 1 = second, and so on
    function whereAmI() {
      const y = scrollY;
      for (let i = 0; i < order.length; i++) {
        if (y <= order[i].to) return i;
        const n = order[i + 1];
        if (n && y < n.from) return i + (reduced ? Math.round((y - order[i].to) / (n.from - order[i].to)) : (y - order[i].to) / (n.from - order[i].to));
      }
      return order.length - 1;
    }
    const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
    function aim() {
      const i = Math.min(stops.length - 1, Math.floor(place));
      const a = stops[i], b = stops[Math.min(stops.length - 1, i + 1)];
      const t = ease(place - i);
      view.at.lerpVectors(a.at, b.at, t);
      view.cam = mix(a.cam, b.cam, t);
      const far = Math.sin(t * Math.PI) * (i === 0 || i === stops.length - 2 ? 0 : 3.4);   // step back between baubles
      const grow = narrow ? (d => d > 20 ? 1.18 : 1.5) : () => 1;
      const fit = narrow ? 1 : Math.max(1, 1.32 / camera.aspect);
      view.dist = mix(a.dist * grow(a.dist), b.dist * grow(b.dist), t) * fit + far;
      view.side = narrow ? 0 : mix(a.side, b.side, t);
      const turn = view.cam + mouse.sx * 0.09;
      const rise = (0.06 - mouse.sy * 0.05) + (place > stops.length - 2 ? 0.13 * ease(Math.max(0, place - (stops.length - 2))) : 0);
      camera.position.set(Math.sin(turn) * Math.cos(rise), Math.sin(rise), Math.cos(turn) * Math.cos(rise)).multiplyScalar(view.dist).add(view.at);
      camera.lookAt(view.at);
      const up = narrow ? mix(i === 0 ? 0.42 : 0.46, 0.46, t) : 0;
      camera.setViewOffset(W, H, -view.side * W / 2, up * H / 2, W, H);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      scene.fog.near = U.uNear.value = view.dist + 1.2;
      scene.fog.far = U.uFar.value = view.dist + mix(9, 34, Math.min(1, view.dist / 34));
      U.uPx.value = H * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360));
      key.position.copy(keyDir).applyAxisAngle(new T.Vector3(0, 1, 0), view.cam).multiplyScalar(30).add(view.at);
      key.target.position.copy(view.at);
      treeMat.uniforms.uKey.value.copy(keyDir).applyAxisAngle(new T.Vector3(0, 1, 0), view.cam);
    }

    /* pointer: the camera leans, baubles swing, clicks open a picture or a firework */
    const proj = new T.Vector3();
    const ballAt = (cx, cy) => hung.find(h => {
      if (!h.userData.ball) return false;
      h.userData.ball.getWorldPosition(proj);
      const d = proj.distanceTo(camera.position);
      proj.project(camera);
      const x = (proj.x * 0.5 + 0.5) * W, y = (-proj.y * 0.5 + 0.5) * H;
      const R = h.userData.r * U.uPx.value / renderer.getPixelRatio() / d;
      return proj.z < 1 && Math.hypot(x - cx, y - cy) < Math.max(R, 22);
    });
    const free = e => !e.target.closest('a, button, dialog, .text > *');
    let lastX = 0;
    addEventListener('pointermove', e => {
      mouse.x = e.clientX / W * 2 - 1;
      mouse.y = -(e.clientY / H * 2 - 1);
      const over = ballAt(e.clientX, e.clientY);
      if (over && !reduced) over.userData.vz += Math.max(-1, Math.min(1, (e.clientX - lastX) * 0.02));
      lastX = e.clientX;
      document.documentElement.style.cursor = over && free(e) ? 'pointer' : '';
      needs = true;
    }, { passive: true });
    addEventListener('click', e => {
      if (!free(e) || $('dialog[open]')) return;
      const over = ballAt(e.clientX, e.clientY);
      if (over && view.dist > 14) document.getElementById(over.userData.id).scrollIntoView();
      else if (over) openPicture(over.userData.id);
      else firework(e.clientX / W * 2 - 1, -(e.clientY / H * 2 - 1), view.dist + (view.dist > 20 ? 6 : 1.5));
    });

    let dark = 0, darkTo = 0, last = 0, lastPlace = 0, auto = 1.6, slow = 0, frames = 0;
    function step(now) {
      requestAnimationFrame(step);
      if (document.hidden) { last = now; return; }
      const raw = (now - last) / 1000;
      const dt = Math.min(0.05, raw);
      last = now;
      if (reduced && !needs) return;
      needs = false;
      const k = reduced ? 1 : 1 - Math.exp(-dt * 7);
      place += (whereAmI() - place) * k;
      mouse.sx += (mouse.x - mouse.sx) * (reduced ? 0 : 1 - Math.exp(-dt * 3));
      mouse.sy += (mouse.y - mouse.sy) * (reduced ? 0 : 1 - Math.exp(-dt * 3));
      dark += (darkTo - dark) * (reduced ? 1 : 1 - Math.exp(-dt * 3.2));
      if (!reduced) {
        U.uTime.value += dt;
        U.uOn.value = Math.min(1, U.uOn.value + dt / 2.6);
      }
      const t = U.uTime.value;
      U.uNight.value = dark;
      fogColor.copy(room).lerp(roomNight, dark);
      key.intensity = mix(2.6, 0.18, dark);
      fill.intensity = mix(0.9, 0.12, dark);
      scene.traverse(o => { if (o.material && o.material.envMapIntensity !== undefined) { const m = o.material; if (m.userData.env === undefined) m.userData.env = m.envMapIntensity; m.envMapIntensity = m.userData.env * mix(1, 0.3, dark); } });
      star.rotation.y = view.cam + Math.sin(t * 0.6) * 0.35;
      const lit = Math.max(0, U.uOn.value * 6 - 5);
      starGlow.material.opacity = lit * (0.55 + 0.06 * Math.sin(t * 2.1) + dark * 0.2);

      aim();
      const speed = (place - lastPlace) / Math.max(dt, 0.001);
      lastPlace = place;
      for (const h of hung) {
        const d = h.userData;
        if (reduced) break;
        d.vz += (-26 * d.az - 1.5 * d.vz - speed * 1.4) * dt;
        d.vx += (-26 * d.ax - 1.5 * d.vx) * dt;
        d.az += d.vz * dt;
        d.ax += d.vx * dt;
        // swing in the plane you see
        h.rotation.set(0, 0, 0);
        h.rotateY(view.cam);
        h.rotateZ(d.az + Math.sin(t * 0.8 + d.drop * 9) * 0.02);
        h.rotateX(d.ax + Math.sin(t * 0.6 + d.r * 5) * 0.015);
        h.rotateY(-view.cam);
        if (d.own && d.own.uMix.value > 0) {
          d.own.uMix.value = Math.min(1, d.own.uMix.value + dt * 2.6);
          if (d.own.uMix.value === 1) { d.own.uA.value = d.own.uB.value; d.own.uAsp.value.x = d.own.uAsp.value.y; d.own.uMix.value = 0; }
        }
      }
      const soft = T.MathUtils.smoothstep;
      const out = Math.max(1 - soft(place, 0.2, 0.6), soft(place, 3.2, 3.7) * (1 - soft(place, 4.25, 4.7)));
      const photo = hung.find(h => h.userData.photo);
      photo.visible = out > 0.01;
      photo.scale.setScalar(Math.max(0.01, out));
      const g = gift.userData;
      if (g.open) {
        g.pop = Math.min(1, g.pop + dt / 1.05);
        const e = g.pop;
        g.lid.position.set(g.land.x * e, g.h + (g.land.y - g.h) * e + 7.5 * e * (1 - e), g.land.z * e);
        g.lid.rotation.set(e * Math.PI * 2, e * 0.7, 0);      // one full turn in the air, lands the right way up
        g.shine.material.opacity = Math.min(1, e * 3) * 0.8;
      }
      if (!reduced) {
        auto -= dt;
        if (auto < 0 && (place < 0.25 || place > order.length - 1.2)) {
          auto = 2.2 + Math.random() * 2.4;
          if (place < 0.25) firework(narrow ? Math.random() * 1.4 - 0.7 : 0.05 + Math.random() * 0.9, 0.35 + Math.random() * 0.5, view.dist + 9);
          else firework(narrow ? Math.random() * 1.4 - 0.7 : -0.1 + Math.random() * 1.1, 0.62 + Math.random() * 0.3, 30);
        }
        stepSparks(dt);
        stepPaper(dt);
      }
      renderer.render(scene, camera);

      // slow computer: draw fewer pixels
      if (++frames > 30 && !document.hidden) {
        slow = raw > 0.034 ? slow + 1 : Math.max(0, slow - 0.5);
        if (slow > 24 && ratio > 0.75) { ratio = Math.max(0.75, ratio * 0.8); slow = 0; resize(); }
      }
    }

    addEventListener('resize', resize);
    addEventListener('scroll', () => { fadeText(); needs = true; }, { passive: true });
    if (document.fonts) document.fonts.ready.then(resize);
    addEventListener('load', resize);
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); document.documentElement.classList.add('no3d'); $$('.in').forEach(n => { n.style.opacity = ''; n.classList.remove('away'); }); });
    resize();
    place = lastPlace = whereAmI();
    requestAnimationFrame(t => { last = t; step(t); });

    return {
      show(id, name) {
        const o = hung.find(h => h.userData.id === id).userData.own;
        const tex = picture(name);
        o.uAsp.value.y = aspectOf(name);
        o.uB.value = tex;
        if (reduced) { o.uA.value = tex; o.uAsp.value.x = o.uAsp.value.y; } else o.uMix.value = 0.001;
        needs = true;
      },
      night(on) { darkTo = on ? 1 : 0; needs = true; },
      present() {
        if (!gift.userData.open) gift.userData.open = true;
        if (reduced) { gift.userData.pop = 1; needs = true; }
        throwPaper();
      },
      midnight() { for (let i = 0; i < 9; i++) setTimeout(() => firework(Math.random() * 1.6 - 0.8, 0.2 + Math.random() * 0.7, view.dist + 8), i * 380); },
      stats: () => ({ place, ratio, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }),
    };
  }

  try {
    if (!window.THREE || !window.PICTURES) throw new Error('3D files are missing');
    scene3d = build();
    window.__tree = scene3d;
  } catch (e) {
    console.warn('The 3D tree could not start:', e.message);
    document.documentElement.classList.add('no3d');
  }
})();
