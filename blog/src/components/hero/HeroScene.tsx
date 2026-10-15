"use client";

import { useEffect, useRef } from "react";
import {
  AdditiveBlending,
  NormalBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  PerspectiveCamera,
  Points,
  Scene,
  ShaderMaterial,
  WebGLRenderer,
} from "three";

/**
 * The masthead's "a little" three.js: a slow wave of points in brand cobalt →
 * amber, drifting behind the title with gentle pointer parallax.
 *
 * Budget rules (the effect must never cost a Core Web Vital):
 *  - one draw call: all motion is in the vertex shader, JS only updates a
 *    uniform per frame;
 *  - DPR capped at 1.5, antialias off (points don't need it);
 *  - pauses when off-screen (IntersectionObserver) or the tab is hidden;
 *  - mounted by HeroBackdrop only after idle, and never on reduced-motion,
 *    Save-Data or low-memory devices.
 */
const VERT = /* glsl */ `
  uniform float uTime;
  uniform vec2 uPointer;
  attribute float aSeed;
  varying float vMix;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    float w = sin(p.x * 0.55 + uTime * 0.45) * 0.55 + cos(p.z * 0.7 + uTime * 0.32) * 0.45;
    p.y += w + sin(aSeed * 6.2831 + uTime * 0.8) * 0.06;
    p.x += uPointer.x * 0.35 * (p.z + 3.0) * 0.18;
    p.y += uPointer.y * 0.25 * (p.z + 3.0) * 0.18;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = (2.2 + aSeed * 2.4) * (6.0 / -mv.z);
    vMix = clamp((p.x + 9.0) / 18.0, 0.0, 1.0);
    vAlpha = smoothstep(-14.0, -3.0, mv.z) * (0.45 + w * 0.35);
  }
`;
const FRAG = /* glsl */ `
  uniform vec3 uA;
  uniform vec3 uB;
  varying float vMix;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c);
    if (d > 0.5) discard;
    float soft = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(mix(uA, uB, vMix), soft * vAlpha);
  }
`;

export default function HeroScene() {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: false, alpha: true, powerPreference: "low-power" });
    } catch {
      return; // no WebGL — the CSS gradient behind stays, nothing breaks
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.domElement.setAttribute("aria-hidden", "true");
    renderer.domElement.style.cssText = "width:100%;height:100%;display:block;opacity:0;transition:opacity 1.2s ease";
    el.appendChild(renderer.domElement);

    const scene = new Scene();
    const camera = new PerspectiveCamera(55, 1, 0.1, 50);
    camera.position.set(0, 2.2, 6.5);
    camera.lookAt(0, 0, -2);

    const COLS = 90;
    const ROWS = 34;
    const pos = new Float32Array(COLS * ROWS * 3);
    const seed = new Float32Array(COLS * ROWS);
    let i = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        pos[i * 3] = (c / (COLS - 1) - 0.5) * 18;
        pos[i * 3 + 1] = 0;
        pos[i * 3 + 2] = -(r / (ROWS - 1)) * 12 + 2;
        seed[i] = Math.random();
        i++;
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(pos, 3));
    geo.setAttribute("aSeed", new BufferAttribute(seed, 1));
    const dark = document.documentElement.classList.contains("dark");
    const mat = new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: dark ? AdditiveBlending : NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uPointer: { value: [0, 0] },
        uA: { value: new Color("#2563ff") },
        uB: { value: new Color("#ffb642") },
      },
    });
    scene.add(new Points(geo, mat));

    const resize = () => {
      const { width, height } = el.getBoundingClientRect();
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    const target = { x: 0, y: 0 };
    const pointer = { x: 0, y: 0 };
    const onMove = (e: PointerEvent) => {
      target.x = (e.clientX / window.innerWidth) * 2 - 1;
      target.y = -((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    let raf = 0;
    let visible = true;
    const start = performance.now();
    const frame = () => {
      raf = 0;
      if (!visible || document.hidden) return;
      pointer.x += (target.x - pointer.x) * 0.04;
      pointer.y += (target.y - pointer.y) * 0.04;
      mat.uniforms.uTime.value = (performance.now() - start) / 1000;
      mat.uniforms.uPointer.value = [pointer.x, pointer.y];
      renderer.render(scene, camera);
      raf = requestAnimationFrame(frame);
    };
    const kick = () => {
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(frame);
    };
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      kick();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", kick);
    kick();
    requestAnimationFrame(() => (renderer.domElement.style.opacity = "1"));

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", kick);
      geo.dispose();
      mat.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div ref={host} className="absolute inset-0" />;
}
