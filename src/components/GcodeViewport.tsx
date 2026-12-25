import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { GradientSettings, ParsedModelResult } from '../types';
import { buildGradientLut } from '../utils/color';

interface GcodeViewportProps {
  model: ParsedModelResult | null;
  settings: GradientSettings;
}

const VERTEX_SHADER = /* glsl */ `
  attribute float aCumulativeE;
  varying float vCumulativeE;
  varying vec3 vWorldNormal;

  void main() {
    vCumulativeE = aCumulativeE;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uGradientLut;
  uniform float uCycleMeters;
  uniform float uOffsetMeters;

  varying float vCumulativeE;
  varying vec3 vWorldNormal;

  void main() {
    float safeCycle = max(0.05, uCycleMeters);
    float u = fract((vCumulativeE + uOffsetMeters) / safeCycle);
    vec3 baseColor = texture2D(uGradientLut, vec2(u, 0.5)).rgb;

    // Minimal fixed soft contour shading so 3D form is legible without specular/PBR complexity
    vec3 n = normalize(vWorldNormal);
    vec3 keyDir = normalize(vec3(0.45, 0.82, 0.55));
    float halfLambert = dot(n, keyDir) * 0.5 + 0.5;
    float shade = 0.72 + 0.28 * halfLambert;

    gl_FragColor = vec4(baseColor * shade, 1.0);
  }
`;

function createBufferGeometry(
  positions: Float32Array,
  normals: Float32Array,
  cumulativeE: Float32Array,
  indices: Uint32Array
): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geom.setAttribute('aCumulativeE', new THREE.BufferAttribute(cumulativeE, 1));
  geom.setIndex(new THREE.BufferAttribute(indices, 1));
  geom.computeBoundingSphere();
  return geom;
}

export function GcodeViewport({ model, settings }: GcodeViewportProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const materialRef = useRef<THREE.ShaderMaterial | null>(null);
  const lutTextureRef = useRef<THREE.DataTexture | null>(null);
  const modelGroupRef = useRef<THREE.Group | null>(null);
  const supportMeshRef = useRef<THREE.Mesh | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const gridSizeRef = useRef<number>(256);
  const bgModeRef = useRef<'dark' | 'light'>(settings.bgMode);

  const rebuildGrid = (scene: THREE.Scene, size: number, bgMode: 'dark' | 'light') => {
    if (gridRef.current) {
      scene.remove(gridRef.current);
      gridRef.current.dispose();
    }
    const centerColor = bgMode === 'light' ? '#cbd5e1' : '#363d4f';
    const lineColor = bgMode === 'light' ? '#e2e8f0' : '#222733';
    const nextGrid = new THREE.GridHelper(size, Math.min(32, Math.max(8, Math.round(size / 16))), centerColor, lineColor);
    scene.add(nextGrid);
    gridRef.current = nextGrid;
  };

  // Initialize Three.js scene once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(settings.bgMode === 'light' ? '#f4f6fa' : '#14171f');
    sceneRef.current = scene;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.5, 4000);
    camera.position.set(160, 130, 180);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxDistance = 2000;
    controls.minDistance = 8;
    controls.target.set(0, 25, 0);
    controls.update();
    controlsRef.current = controls;

    // Initial reference grid (256mm Bambu bed)
    rebuildGrid(scene, 256, settings.bgMode);

    // Gradient 1D LUT texture
    const lutData = buildGradientLut(settings.colorA, settings.colorB, 256);
    const lutTex = new THREE.DataTexture(lutData, 256, 1, THREE.RGBAFormat);
    lutTex.wrapS = THREE.RepeatWrapping;
    lutTex.wrapT = THREE.ClampToEdgeWrapping;
    lutTex.magFilter = THREE.LinearFilter;
    lutTex.minFilter = THREE.LinearFilter;
    lutTex.colorSpace = THREE.NoColorSpace;
    lutTex.needsUpdate = true;
    lutTextureRef.current = lutTex;

    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: {
        uGradientLut: { value: lutTex },
        uCycleMeters: { value: settings.cycleMeters },
        uOffsetMeters: { value: settings.offsetMeters },
      },
      side: THREE.FrontSide,
    });
    materialRef.current = material;

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(1, Math.floor(entry.contentRect.width));
        const h = Math.max(1, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.dispose();
      material.dispose();
      lutTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  // Live 60fps shader uniform & LUT updates (zero geometry rebuild)
  useEffect(() => {
    const mat = materialRef.current;
    const tex = lutTextureRef.current;
    if (!mat || !tex) return;

    const lutData = buildGradientLut(settings.colorA, settings.colorB, 256);
    (tex.image.data as Uint8Array).set(lutData);
    tex.needsUpdate = true;

    mat.uniforms.uCycleMeters.value = Math.max(0.05, settings.cycleMeters);
    mat.uniforms.uOffsetMeters.value = settings.offsetMeters;
  }, [settings.colorA, settings.colorB, settings.cycleMeters, settings.offsetMeters]);

  // Toggle support mesh visibility cleanly
  useEffect(() => {
    if (supportMeshRef.current) {
      supportMeshRef.current.visible = settings.showSupport;
    }
  }, [settings.showSupport]);

  // Switch 3D viewport dark/light background & grid colors live
  useEffect(() => {
    bgModeRef.current = settings.bgMode;
    const scene = sceneRef.current;
    if (!scene) return;
    scene.background = new THREE.Color(settings.bgMode === 'light' ? '#f4f6fa' : '#14171f');
    rebuildGrid(scene, gridSizeRef.current, settings.bgMode);
  }, [settings.bgMode]);

  // Load new parsed model geometry & auto-frame camera
  useEffect(() => {
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const material = materialRef.current;
    if (!scene || !camera || !controls || !material) return;

    // Dispose previous meshes
    if (modelGroupRef.current) {
      modelGroupRef.current.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
        }
      });
      scene.remove(modelGroupRef.current);
      modelGroupRef.current = null;
      supportMeshRef.current = null;
    }

    if (!model) return;

    const group = new THREE.Group();
    const { bounds } = model.stats;

    // Center model horizontally at X=0, Z=0 and rest bottom at Y=0
    // Recall G-code (X, Y, Z) -> Three.js (X, Z, -Y)
    const centerX = (bounds.minX + bounds.maxX) * 0.5;
    const centerY = (bounds.minY + bounds.maxY) * 0.5;
    const minZ = bounds.minZ;
    group.position.set(-centerX, -minZ, centerY);

    if (model.modelMesh.indices.length > 0) {
      const modelGeom = createBufferGeometry(
        model.modelMesh.positions,
        model.modelMesh.normals,
        model.modelMesh.cumulativeE,
        model.modelMesh.indices
      );
      const modelMesh = new THREE.Mesh(modelGeom, material);
      group.add(modelMesh);
    }

    if (model.supportMesh.indices.length > 0) {
      const supportGeom = createBufferGeometry(
        model.supportMesh.positions,
        model.supportMesh.normals,
        model.supportMesh.cumulativeE,
        model.supportMesh.indices
      );
      const supportMesh = new THREE.Mesh(supportGeom, material);
      supportMesh.visible = settings.showSupport;
      group.add(supportMesh);
      supportMeshRef.current = supportMesh;
    }

    scene.add(group);
    modelGroupRef.current = group;

    // Fit reference grid size
    const sizeX = Math.max(10, bounds.maxX - bounds.minX);
    const sizeY = Math.max(10, bounds.maxY - bounds.minY);
    const sizeZ = Math.max(5, bounds.maxZ - bounds.minZ);
    const maxFootprint = Math.max(sizeX, sizeY);
    const gridSize = Math.max(180, Math.ceil((maxFootprint * 1.6) / 32) * 32);
    gridSizeRef.current = gridSize;
    rebuildGrid(scene, gridSize, bgModeRef.current);

    // Auto-frame camera nicely
    const radius = Math.max(15, 0.5 * Math.hypot(sizeX, sizeY, sizeZ));
    const dist = radius / Math.sin((camera.fov * Math.PI) / 360) * 1.15;
    controls.target.set(0, sizeZ * 0.45, 0);
    camera.position.set(dist * 0.68, sizeZ * 0.45 + dist * 0.48, dist * 0.78);
    camera.near = Math.max(0.1, radius * 0.005);
    camera.far = Math.max(2000, dist * 12);
    camera.updateProjectionMatrix();
    controls.update();
  }, [model]);

  return <div ref={containerRef} className="viewport-canvas" />;
}
