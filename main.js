import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

/* ============================================================
   SANGUINE — interactive WebGL study
   Palette: Cotton #EDEBDE · Cherry #810100 · Maroon #630102 · Noir #1B1716
   ============================================================ */

const PALETTE = {
  cotton: new THREE.Color("#edebde"),
  cherry: new THREE.Color("#810100"),
  maroon: new THREE.Color("#630102"),
  noir:   new THREE.Color("#1b1716"),
};

/* ---------- GLSL: classic 3D simplex noise (Ashima / Stefan Gustavson) ---------- */
const NOISE_GLSL = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);
  const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));
  vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);
  vec3 l=1.0-g;
  vec3 i1=min(g.xyz,l.zxy);
  vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;
  vec3 x2=x0-i2+C.yyy;
  vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(
    i.z+vec4(0.0,i1.z,i2.z,1.0))
    +i.y+vec4(0.0,i1.y,i2.y,1.0))
    +i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857;
  vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);
  vec4 x_=floor(j*ns.z);
  vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;
  vec4 y=y_*ns.x+ns.yyyy;
  vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);
  vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;
  vec4 s1=floor(b1)*2.0+1.0;
  vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;
  vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);
  vec3 p1=vec3(a0.zw,h.y);
  vec3 p2=vec3(a1.xy,h.z);
  vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);
  m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
`;

/* ============================================================
   Scene
   ============================================================ */
const canvas = document.getElementById("webgl");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.92;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(new THREE.Color("#100c0b"), 0.085);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 0, 6.2);

/* ---------- The Object: displaced icosahedron ---------- */
const orbUniforms = {
  uTime:      { value: 0 },
  uAmp:       { value: 0.32 },
  uFreq:      { value: 1.15 },
  uColor:     { value: PALETTE.cherry.clone() },
  uColorDeep: { value: PALETTE.maroon.clone() },
  uRim:       { value: PALETTE.cotton.clone() },
  uHover:     { value: 0 },
};

const orbMat = new THREE.ShaderMaterial({
  uniforms: orbUniforms,
  vertexShader: NOISE_GLSL + /* glsl */ `
    uniform float uTime, uAmp, uFreq, uHover;
    varying float vDisp;
    varying vec3  vNormalW;
    varying vec3  vViewDir;
    void main(){
      float t = uTime * 0.32;
      float n = snoise(position * uFreq + vec3(0.0, 0.0, t));
      n += 0.5 * snoise(position * uFreq * 2.1 + vec3(t * 0.6));
      float disp = n * (uAmp + uHover * 0.16);
      vDisp = disp;
      vec3 pos = position + normal * disp;
      vec4 mv = modelViewMatrix * vec4(pos, 1.0);
      vNormalW = normalize(normalMatrix * normal);
      vViewDir = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor, uColorDeep, uRim;
    uniform float uHover;
    varying float vDisp;
    varying vec3  vNormalW;
    varying vec3  vViewDir;
    void main(){
      float fres = pow(1.0 - max(dot(vNormalW, vViewDir), 0.0), 3.0);
      vec3 base = mix(uColorDeep, uColor, smoothstep(-0.3, 0.45, vDisp));
      vec3 col  = base + uRim * fres * (0.45 + uHover * 0.35);
      col += uColor * fres * 0.35;          // cherry rim feed (subtle)
      col = min(col, vec3(0.9));            // cap so bright picks don't blow out
      gl_FragColor = vec4(col, 1.0);
    }
  `,
});

const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, 64), orbMat);
scene.add(orb);

/* ---------- Wireframe shell ---------- */
const shellUniforms = {
  uTime: { value: 0 },
  uAmp:  { value: 0.18 },
  uFreq: { value: 0.9 },
  uColor:{ value: PALETTE.cotton.clone() },
};
const shellMat = new THREE.ShaderMaterial({
  uniforms: shellUniforms,
  wireframe: true,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  vertexShader: NOISE_GLSL + /* glsl */ `
    uniform float uTime, uAmp, uFreq;
    void main(){
      float t = uTime * 0.22;
      float n = snoise(position * uFreq + vec3(t, t*0.5, 0.0));
      vec3 pos = position + normal * n * uAmp;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    void main(){ gl_FragColor = vec4(uColor, 0.06); }
  `,
});
const shell = new THREE.Mesh(new THREE.IcosahedronGeometry(1.95, 12), shellMat);
scene.add(shell);

/* ---------- Particle dust ---------- */
const COUNT = 2600;
const pPos = new Float32Array(COUNT * 3);
const pScale = new Float32Array(COUNT);
for (let i = 0; i < COUNT; i++) {
  const r = 2.6 + Math.pow(Math.random(), 2.0) * 5.5;
  const th = Math.random() * Math.PI * 2;
  const ph = Math.acos(2 * Math.random() - 1);
  pPos[i*3]   = r * Math.sin(ph) * Math.cos(th);
  pPos[i*3+1] = r * Math.sin(ph) * Math.sin(th) * 0.7;
  pPos[i*3+2] = r * Math.cos(ph);
  pScale[i] = Math.random();
}
const pGeo = new THREE.BufferGeometry();
pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
pGeo.setAttribute("aScale", new THREE.BufferAttribute(pScale, 1));
const pUniforms = {
  uTime: { value: 0 },
  uColorA: { value: PALETTE.cherry.clone() },
  uColorB: { value: PALETTE.cotton.clone() },
  uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
};
const pMat = new THREE.ShaderMaterial({
  uniforms: pUniforms,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  vertexShader: /* glsl */ `
    uniform float uTime, uPixelRatio;
    attribute float aScale;
    varying float vTw;
    void main(){
      vec3 p = position;
      float a = uTime * 0.05 + aScale * 6.28;
      p.x += sin(a) * 0.12;
      p.y += cos(a * 0.8) * 0.12;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      vTw = 0.5 + 0.5 * sin(uTime * 1.5 + aScale * 30.0);
      gl_PointSize = (4.0 + aScale * 26.0) * uPixelRatio / -mv.z;
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uColorA, uColorB;
    varying float vTw;
    void main(){
      float d = length(gl_PointCoord - 0.5);
      if (d > 0.5) discard;
      float a = smoothstep(0.5, 0.0, d) * (0.25 + vTw * 0.55);
      vec3 c = mix(uColorA, uColorB, vTw);
      gl_FragColor = vec4(c, a);
    }
  `,
});
const points = new THREE.Points(pGeo, pMat);
scene.add(points);

/* ---------- Post-processing: bloom ---------- */
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.55,   // strength
  0.6,    // radius
  0.55    // threshold
);
composer.addPass(bloom);

/* ============================================================
   Interaction — pointer drag + parallax
   ============================================================ */
const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
const drag = { active: false, x: 0, y: 0, rotX: 0, rotY: 0, velX: 0, velY: 0 };

window.addEventListener("pointermove", (e) => {
  pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.ty = -((e.clientY / window.innerHeight) * 2 - 1);
  if (drag.active) {
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    drag.velY = dx * 0.005;
    drag.velX = dy * 0.005;
    drag.rotY += drag.velY;
    drag.rotX += drag.velX;
    drag.x = e.clientX; drag.y = e.clientY;
  }
});
canvas.addEventListener("pointerdown", (e) => {
  drag.active = true; drag.x = e.clientX; drag.y = e.clientY;
  gsap.to(orbUniforms.uHover, { value: 1, duration: 0.6 });
});
window.addEventListener("pointerup", () => {
  drag.active = false;
  gsap.to(orbUniforms.uHover, { value: 0, duration: 1.2 });
});

/* ---------- Swatch → recolor object ---------- */
const swatchEls = document.querySelectorAll(".swatch");
const targets = { color: PALETTE.cherry.clone(), deep: PALETTE.maroon.clone() };
// cap perceptual luminance so a near-white pick (Cotton) reads as a muted
// pearl instead of an over-bloomed white blob; reds/noir pass through unchanged.
function orbColor(hex) {
  const c = new THREE.Color(hex);
  const lum = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
  if (lum > 0.5) c.multiplyScalar(0.5 / lum);
  return c;
}

swatchEls.forEach((el) => {
  el.addEventListener("pointerenter", () => {
    const c = orbColor(el.dataset.color);
    const deep = c.clone().multiplyScalar(0.5);
    gsap.to(orbUniforms.uColor.value,     { r: c.r, g: c.g, b: c.b, duration: 0.9, ease: "power2.out" });
    gsap.to(orbUniforms.uColorDeep.value, { r: deep.r, g: deep.g, b: deep.b, duration: 0.9, ease: "power2.out" });
    gsap.to(pUniforms.uColorA.value,      { r: c.r, g: c.g, b: c.b, duration: 0.9 });
    gsap.to(orbUniforms.uAmp,             { value: 0.45, duration: 0.5, yoyo: true, repeat: 1, ease: "sine.inOut" });
  });
});
// reset to cherry when leaving the palette grid
document.querySelector(".swatches")?.addEventListener("pointerleave", () => {
  const c = PALETTE.cherry, deep = PALETTE.maroon;
  gsap.to(orbUniforms.uColor.value,     { r: c.r, g: c.g, b: c.b, duration: 1.1 });
  gsap.to(orbUniforms.uColorDeep.value, { r: deep.r, g: deep.g, b: deep.b, duration: 1.1 });
  gsap.to(pUniforms.uColorA.value,      { r: c.r, g: c.g, b: c.b, duration: 1.1 });
});

/* ============================================================
   Resize
   ============================================================ */
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  pUniforms.uPixelRatio.value = Math.min(window.devicePixelRatio, 2);
}
window.addEventListener("resize", onResize);

/* ============================================================
   Render loop
   ============================================================ */
const clock = new THREE.Clock();
let scrollProgress = 0;       // 0..1 across whole page, set by Lenis

function tick() {
  const t = clock.getElapsedTime();
  orbUniforms.uTime.value = t;
  shellUniforms.uTime.value = t;
  pUniforms.uTime.value = t;

  // damped pointer
  pointer.x += (pointer.tx - pointer.x) * 0.05;
  pointer.y += (pointer.ty - pointer.y) * 0.05;

  // drag inertia when released
  if (!drag.active) {
    drag.rotY += drag.velY;
    drag.rotX += drag.velX;
    drag.velY *= 0.94;
    drag.velX *= 0.94;
  }

  // idle auto-spin + drag + parallax
  orb.rotation.y = drag.rotY + t * 0.06 + pointer.x * 0.25;
  orb.rotation.x = drag.rotX * 0.6 + pointer.y * 0.18;
  shell.rotation.y = orb.rotation.y * 0.7 - t * 0.03;
  shell.rotation.x = orb.rotation.x * 0.5;
  points.rotation.y = t * 0.02 + pointer.x * 0.1;

  // scroll: drift the object across the viewport (right → left) + gentle zoom
  orb.position.x = (0.5 - scrollProgress) * 2.9;   // +1.45 at top → -1.45 at end
  orb.position.y = Math.sin(scrollProgress * Math.PI) * 0.35 - 0.1;
  shell.position.copy(orb.position);
  points.position.x = orb.position.x * 0.4;
  camera.position.z = 6.6 - scrollProgress * 1.0;
  const scl = 0.92 - scrollProgress * 0.08;
  orb.scale.setScalar(scl);
  shell.scale.setScalar(scl);

  composer.render();
  requestAnimationFrame(tick);
}

/* ============================================================
   Smooth scroll (Lenis) + GSAP reveals
   ============================================================ */
const lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 1.0 });
window.lenis = lenis; // debug handle
lenis.on("scroll", (e) => {
  scrollProgress = e.animatedScroll / (e.limit || 1);
});
function raf(time) { lenis.raf(time); requestAnimationFrame(raf); }
requestAnimationFrame(raf);

// anchor links through Lenis
document.querySelectorAll('a[href^="#"]').forEach((a) => {
  a.addEventListener("click", (e) => {
    const id = a.getAttribute("href");
    if (id.length > 1) { e.preventDefault(); lenis.scrollTo(id, { offset: 0, duration: 1.4 }); }
    else { e.preventDefault(); lenis.scrollTo(0, { duration: 1.4 }); }
  });
});

gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.defaults({ start: "top 82%" });

// Arm hidden state immediately so GSAP owns the transform from the first frame
// (prevents the CSS-percent-transform cache desync). Loader hides any flash.
gsap.set(".reveal-y", { yPercent: 110 });

function initReveals() {
  // masked lines start fully below their clip
  gsap.set(".reveal-y", { yPercent: 110 });

  // hero masked lines rise on load
  gsap.to(".hero__title .reveal-y", {
    yPercent: 0, duration: 1.1, ease: "power4.out", stagger: 0.12, delay: 0.1,
  });

  document.querySelectorAll(".reveal").forEach((el) => {
    gsap.to(el, {
      opacity: 1, y: 0, duration: 1.0, ease: "power3.out",
      scrollTrigger: { trigger: el },
    });
  });

  // section masked lines rise on scroll
  document.querySelectorAll(".reveal-y").forEach((el) => {
    if (el.closest(".hero__title")) return; // handled above
    gsap.to(el, {
      yPercent: 0, duration: 1.1, ease: "power4.out",
      scrollTrigger: { trigger: el.closest("section") || el },
    });
  });

  // swatches stagger in
  gsap.from(".swatch", {
    yPercent: 18, opacity: 0, duration: 0.9, ease: "power3.out", stagger: 0.08,
    scrollTrigger: { trigger: ".swatches" },
  });
}

/* ============================================================
   Custom cursor + magnetic CTA
   ============================================================ */
const cursor = document.getElementById("cursor");
const cursorDot = document.getElementById("cursorDot");
const cur = { x: innerWidth/2, y: innerHeight/2, tx: innerWidth/2, ty: innerHeight/2 };
window.addEventListener("pointermove", (e) => { cur.tx = e.clientX; cur.ty = e.clientY; });
function cursorLoop() {
  cur.x += (cur.tx - cur.x) * 0.18;
  cur.y += (cur.ty - cur.y) * 0.18;
  cursor.style.transform = `translate(${cur.x}px, ${cur.y}px)`;
  cursorDot.style.transform = `translate(${cur.tx}px, ${cur.ty}px)`;
  requestAnimationFrame(cursorLoop);
}
cursorLoop();
document.querySelectorAll("[data-cursor]").forEach((el) => {
  el.addEventListener("pointerenter", () => cursor.classList.add("is-active"));
  el.addEventListener("pointerleave", () => cursor.classList.remove("is-active"));
});
// magnetic button
document.querySelectorAll("[data-magnetic]").forEach((el) => {
  el.addEventListener("pointermove", (e) => {
    const r = el.getBoundingClientRect();
    const mx = e.clientX - (r.left + r.width/2);
    const my = e.clientY - (r.top + r.height/2);
    gsap.to(el, { x: mx * 0.35, y: my * 0.45, duration: 0.5, ease: "power3.out" });
  });
  el.addEventListener("pointerleave", () => gsap.to(el, { x: 0, y: 0, duration: 0.6, ease: "elastic.out(1,0.4)" }));
});

/* ============================================================
   Loader → start
   ============================================================ */
const loader = document.getElementById("loader");
const loaderFill = document.getElementById("loaderFill");
const loaderPct = document.getElementById("loaderPct");

function runLoader() {
  const obj = { v: 0 };
  gsap.to(obj, {
    v: 100, duration: 1.6, ease: "power2.inOut",
    onUpdate() {
      const v = Math.round(obj.v);
      loaderFill.style.width = v + "%";
      loaderPct.textContent = String(v).padStart(2, "0");
    },
    onComplete() {
      loader.classList.add("is-done");
      initReveals();
    },
  });
}

// kick everything off
tick();
runLoader();
