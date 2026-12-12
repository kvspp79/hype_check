import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

interface Hero3DProps {
  reduceMotion: boolean;
  darkMode: boolean;
}

function detectSoftwareOrNoWebGL(): { ok: boolean; isSoftware: boolean } {
  try {
    const testCanvas = document.createElement('canvas');
    const gl =
      (testCanvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (testCanvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return { ok: false, isSoftware: true };
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    let rendererStr = '';
    if (debugInfo) {
      rendererStr = String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) ?? '');
    }
    const isSoftware = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { ok: true, isSoftware };
  } catch {
    return { ok: false, isSoftware: true };
  }
}

/**
 * Static high-craft manga-noir SVG fallback for reduced-motion or low-power devices.
 */
const HeroStaticFallback: React.FC = () => (
  <div
    className="relative w-full h-full flex items-center justify-center rounded-xl border border-[var(--hc-border)] bg-[var(--hc-surface)] overflow-hidden bg-halftone"
    aria-label="Stylized market candlesticks and rising price ribbon"
  >
    <svg
      viewBox="0 0 420 260"
      className="w-full h-full max-h-[260px]"
      role="img"
      aria-label="Stylized historical price chart ribbon and candlesticks"
    >
      <defs>
        <linearGradient id="hcRibbon" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="var(--hc-violet)" />
          <stop offset="55%" stopColor="var(--hc-mint)" />
          <stop offset="100%" stopColor="var(--hc-amber)" />
        </linearGradient>
      </defs>
      {/* Subtle grid */}
      {[55, 105, 155, 205].map((y) => (
        <line
          key={y}
          x1="24"
          y1={y}
          x2="396"
          y2={y}
          stroke="var(--hc-border)"
          strokeDasharray="4 6"
          strokeWidth="1"
        />
      ))}
      {/* Candlesticks */}
      {[
        { x: 52, top: 158, h: 40, up: true },
        { x: 96, top: 132, h: 48, up: true },
        { x: 140, top: 146, h: 36, up: false },
        { x: 184, top: 112, h: 52, up: true },
        { x: 228, top: 126, h: 34, up: false },
        { x: 272, top: 88, h: 54, up: true },
        { x: 316, top: 70, h: 46, up: true },
        { x: 360, top: 54, h: 52, up: true },
      ].map((c, idx) => (
        <g key={idx}>
          <line
            x1={c.x}
            y1={c.top - 16}
            x2={c.x}
            y2={c.top + c.h + 16}
            stroke={c.up ? 'var(--hc-mint)' : 'var(--hc-coral)'}
            strokeWidth="2"
            strokeOpacity="0.65"
          />
          <rect
            x={c.x - 10}
            y={c.top}
            width="20"
            height={c.h}
            rx="4"
            fill={c.up ? 'var(--hc-mint)' : 'var(--hc-coral)'}
            fillOpacity="0.22"
            stroke={c.up ? 'var(--hc-mint)' : 'var(--hc-coral)'}
            strokeWidth="2"
          />
        </g>
      ))}
      {/* Ribbon */}
      <path
        d="M 28 194 C 85 168, 125 178, 175 134 C 225 90, 260 120, 315 80 C 350 56, 376 52, 396 42"
        fill="none"
        stroke="url(#hcRibbon)"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <circle cx="396" cy="42" r="6" fill="var(--hc-mint)" />
    </svg>
  </div>
);

/**
 * Lazy-loaded Three.js hero scene: floating 3D price ribbon and glass-style candlesticks
 * reacting smoothly to pointer parallax, with graceful fallback on reduced-motion / no WebGL.
 */
const Hero3D: React.FC<Hero3DProps> = ({ reduceMotion, darkMode }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [fallback, setFallback] = useState<boolean>(reduceMotion);

  useEffect(() => {
    if (reduceMotion) {
      setFallback(true);
      return;
    }

    const caps = detectSoftwareOrNoWebGL();
    if (!caps.ok) {
      setFallback(true);
      return;
    }

    const container = containerRef.current;
    if (!container) return;

    setFallback(false);

    const width = container.clientWidth || 440;
    const height = container.clientHeight || 280;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    camera.position.set(0, 0.7, 7.6);

    const renderer = new THREE.WebGLRenderer({
      antialias: !caps.isSoftware,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(caps.isSoftware ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Environment reflections
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    // Lighting
    scene.add(new THREE.AmbientLight(0xffffff, darkMode ? 0.55 : 0.85));
    const keyLight = new THREE.DirectionalLight(0x3cf2b0, 1.5);
    keyLight.position.set(5, 6, 6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x8b7cff, 1.2);
    rimLight.position.set(-5, -2, 4);
    scene.add(rimLight);

    const group = new THREE.Group();
    scene.add(group);

    // Subtle geometric grid base
    const grid = new THREE.GridHelper(10, 14, darkMode ? 0x26304a : 0x94a3b8, darkMode ? 0x182038 : 0xcbd5e1);
    grid.position.y = -1.65;
    group.add(grid);

    // Floating 3D price ribbon
    const ribbonPoints = [
      new THREE.Vector3(-3.3, -1.1, 0.2),
      new THREE.Vector3(-2.1, -0.5, -0.2),
      new THREE.Vector3(-1.0, -0.75, 0.35),
      new THREE.Vector3(0.1, 0.15, 0.05),
      new THREE.Vector3(1.2, -0.05, -0.25),
      new THREE.Vector3(2.2, 0.85, 0.2),
      new THREE.Vector3(3.3, 1.25, 0.0),
    ];
    const curve = new THREE.CatmullRomCurve3(ribbonPoints);
    const tubeGeo = new THREE.TubeGeometry(curve, 72, 0.1, 14, false);
    const tubeMat = new THREE.MeshStandardMaterial({
      color: darkMode ? 0x3cf2b0 : 0x059669,
      emissive: darkMode ? 0x16805c : 0x047857,
      emissiveIntensity: 0.4,
      metalness: 0.35,
      roughness: 0.2,
    });
    const ribbonMesh = new THREE.Mesh(tubeGeo, tubeMat);
    group.add(ribbonMesh);

    // Glass-like candlesticks
    const candleSpecs = [
      { x: -2.6, y: -0.65, h: 0.9, up: true },
      { x: -1.75, y: -0.35, h: 1.15, up: true },
      { x: -0.9, y: -0.5, h: 0.8, up: false },
      { x: -0.05, y: 0.05, h: 1.25, up: true },
      { x: 0.8, y: -0.15, h: 0.78, up: false },
      { x: 1.65, y: 0.45, h: 1.35, up: true },
      { x: 2.5, y: 0.8, h: 1.15, up: true },
    ];

    const disposables: Array<{ dispose: () => void }> = [tubeGeo, tubeMat, envTex, pmrem];
    const candles: Array<{ mesh: THREE.Object3D; baseY: number; phase: number }> = [];

    candleSpecs.forEach((spec, idx) => {
      const candleGroup = new THREE.Group();
      const bodyGeo = new THREE.BoxGeometry(0.42, spec.h, 0.42);
      const colorHex = spec.up ? (darkMode ? 0x3cf2b0 : 0x059669) : (darkMode ? 0xff5c7a : 0xe11d48);

      // Avoid expensive transmission pass on software WebGL
      const bodyMat = caps.isSoftware
        ? new THREE.MeshStandardMaterial({
            color: colorHex,
            transparent: true,
            opacity: 0.65,
            roughness: 0.25,
            metalness: 0.15,
          })
        : new THREE.MeshPhysicalMaterial({
            color: colorHex,
            roughness: 0.12,
            metalness: 0.08,
            clearcoat: 1.0,
            clearcoatRoughness: 0.1,
            transparent: true,
            opacity: 0.72,
          });

      const body = new THREE.Mesh(bodyGeo, bodyMat);
      candleGroup.add(body);

      const wickGeo = new THREE.CylinderGeometry(0.03, 0.03, spec.h + 0.75, 8);
      const wickMat = new THREE.MeshStandardMaterial({
        color: darkMode ? 0xf2f5ff : 0x334155,
        roughness: 0.3,
        metalness: 0.5,
      });
      const wick = new THREE.Mesh(wickGeo, wickMat);
      candleGroup.add(wick);

      candleGroup.position.set(spec.x, spec.y, idx % 2 === 0 ? -0.35 : 0.35);
      group.add(candleGroup);
      candles.push({ mesh: candleGroup, baseY: spec.y, phase: idx * 0.7 });
      disposables.push(bodyGeo, bodyMat, wickGeo, wickMat);
    });

    // Pointer parallax state
    const pointer = { x: 0, y: 0 };
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      pointer.x = THREE.MathUtils.clamp(nx, -1, 1);
      pointer.y = THREE.MathUtils.clamp(ny, -1, 1);
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 440;
      const h = container.clientHeight || 280;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    const timer = new THREE.Timer();
    timer.connect(document);
    let frameId = 0;
    let disposed = false;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!('fenceSync' in gl)) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const animate = () => {
      if (disposed) return;
      timer.update();
      const t = timer.getElapsed();
      const delta = Math.min(timer.getDelta(), 0.1);

      // Smooth pointer parallax with frame-rate independent damping
      const targetRotY = pointer.x * 0.28 + Math.sin(t * 0.35) * 0.08;
      const targetRotX = pointer.y * 0.14 + 0.08;
      group.rotation.y = THREE.MathUtils.damp(group.rotation.y, targetRotY, 4.5, delta);
      group.rotation.x = THREE.MathUtils.damp(group.rotation.x, targetRotX, 4.5, delta);

      for (const c of candles) {
        c.mesh.position.y = c.baseY + Math.sin(t * 1.1 + c.phase) * 0.08;
      }

      renderer.render(scene, camera);
      if (caps.isSoftware) {
        afterDraw(animate);
      } else {
        frameId = requestAnimationFrame(animate);
      }
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      timer.dispose();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      for (const d of disposables) {
        d.dispose();
      }
      renderer.dispose();
      container.innerHTML = '';
    };
  }, [reduceMotion, darkMode]);

  if (fallback) {
    return <HeroStaticFallback />;
  }

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full min-h-[250px] rounded-xl border border-[var(--hc-border)] bg-[var(--hc-surface)] overflow-hidden"
      aria-label="Interactive 3D floating price ribbon and glass candlesticks"
      role="img"
    />
  );
};

export default Hero3D;
