import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { GradientSettings, ParsedModelResult, ViewportBgMode } from '../types';
import { buildGradientLut } from '../utils/color';

interface GcodeViewportProps {
  model: ParsedModelResult | null;
  settings: GradientSettings;
}

const VERTEX_SHADER = /* glsl */ `
  attribute float aCumulativeE;
  varying float vCumulativeE;
  varying vec3 vWorldNormal;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    vCumulativeE = aCumulativeE;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`;

// Bambu Studio-inspired view-space studio shading:
// - Camera-attached key + fill light so every orbited side stays clearly lit
// - Subtle bead-groove darkening on the underside of each 0.2mm layer for crisp FDM texture
// - Gentle satin plastic sheen that preserves true dual-color gradient hues
const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uGradientLut;
  uniform float uCycleMeters;
  uniform float uOffsetMeters;

  varying float vCumulativeE;
  varying vec3 vWorldNormal;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    float safeCycle = max(0.05, uCycleMeters);
    float u = fract((vCumulativeE + uOffsetMeters) / safeCycle);
    vec3 baseColor = texture2D(uGradientLut, vec2(u, 0.5)).rgb;

    vec3 n = normalize(vViewNormal);
    vec3 v = normalize(vViewDir);
    vec3 wn = normalize(vWorldNormal);

    // Camera-space studio key (upper-left-front) + soft side fill
    vec3 keyDir = normalize(vec3(-0.36, 0.72, 0.59));
    vec3 fillDir = normalize(vec3(0.58, 0.22, 0.42));

    float ndlKey = max(dot(n, keyDir), 0.0);
    float ndlFill = max(dot(n, fillDir), 0.0);

    // Layer-groove depth from world-space vertical normal
    float hemi = wn.y * 0.5 + 0.5;
    float grooveAO = mix(0.82, 1.03, hemi);

    // Soft satin PLA highlight (Bambu Studio style, subtle & never washes out color)
    vec3 halfVec = normalize(keyDir + v);
    float spec = pow(max(dot(n, halfVec), 0.0), 30.0) * 0.13;

    float diffuse = 0.52 + 0.36 * ndlKey + 0.12 * ndlFill;
    vec3 finalColor = baseColor * diffuse * grooveAO + vec3(spec);

    gl_FragColor = vec4(clamp(finalColor, 0.0, 1.0), 1.0);
  }
`;

interface PlatePalette {
  plateTop: string;
  plateEdge: string;
  minorGrid: string;
  majorGrid: string;
  outerBorder: string;
  shadowColor: string;
  shadowOpacity: number;
}

const PLATE_PALETTES: Record<ViewportBgMode, PlatePalette> = {
  // Bambu Studio classic neutral gray studio + dark charcoal PEI textured build plate
  bambu: {
    plateTop: '#434852',
    plateEdge: '#2c3038',
    minorGrid: '#555c69',
    majorGrid: '#6f7888',
    outerBorder: '#7c8596',
    shadowColor: '#000000',
    shadowOpacity: 0.16,
  },
  dark: {
    plateTop: '#2a2f3a',
    plateEdge: '#1c2028',
    minorGrid: '#383f4e',
    majorGrid: '#505a6e',
    outerBorder: '#5f6a80',
    shadowColor: '#000000',
    shadowOpacity: 0.28,
  },
  light: {
    plateTop: '#e3e7ee',
    plateEdge: '#c7cfdc',
    minorGrid: '#d2d8e2',
    majorGrid: '#b4bece',
    outerBorder: '#9aa7bc',
    shadowColor: '#0f172a',
    shadowOpacity: 0.08,
  },
};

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

/**
 * Generates a high-res procedural canvas texture for the Bambu-style PEI build plate
 * with subtle 10mm minor grid, 50mm major grid, and clean border frame.
 */
function createBuildPlateTexture(sizeMm: number, palette: PlatePalette): THREE.CanvasTexture {
  const texSize = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = texSize;
  canvas.height = texSize;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = palette.plateTop;
  ctx.fillRect(0, 0, texSize, texSize);

  const pxPerMm = texSize / sizeMm;
  const stepMinor = 10;
  const stepMajor = 50;

  // Minor 10mm grid
  ctx.strokeStyle = palette.minorGrid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let mm = stepMinor; mm < sizeMm; mm += stepMinor) {
    if (mm % stepMajor === 0) continue;
    const p = Math.round(mm * pxPerMm) + 0.5;
    ctx.moveTo(p, 0);
    ctx.lineTo(p, texSize);
    ctx.moveTo(0, p);
    ctx.lineTo(texSize, p);
  }
  ctx.stroke();

  // Major 50mm grid
  ctx.strokeStyle = palette.majorGrid;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let mm = stepMajor; mm < sizeMm; mm += stepMajor) {
    const p = Math.round(mm * pxPerMm) + 0.5;
    ctx.moveTo(p, 0);
    ctx.lineTo(p, texSize);
    ctx.moveTo(0, p);
    ctx.lineTo(texSize, p);
  }
  ctx.stroke();

  // Subtle center crosshair
  ctx.strokeStyle = palette.outerBorder;
  ctx.lineWidth = 1.5;
  const mid = texSize * 0.5;
  ctx.beginPath();
  ctx.moveTo(mid - 14, mid);
  ctx.lineTo(mid + 14, mid);
  ctx.moveTo(mid, mid - 14);
  ctx.lineTo(mid, mid + 14);
  ctx.stroke();

  // Outer perimeter frame
  ctx.strokeStyle = palette.outerBorder;
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, texSize - 4, texSize - 4);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function buildBuildPlateGroup(sizeMm: number, bgMode: ViewportBgMode): THREE.Group {
  const palette = PLATE_PALETTES[bgMode];
  const group = new THREE.Group();
  const thickness = 2.4;

  // Main build plate slab (top surface sits cleanly at y = -0.08 to avoid z-fighting with first layer)
  const topTex = createBuildPlateTexture(sizeMm, palette);
  const sideMat = new THREE.MeshBasicMaterial({ color: palette.plateEdge });
  const topMat = new THREE.MeshBasicMaterial({ map: topTex });
  const plateGeom = new THREE.BoxGeometry(sizeMm, thickness, sizeMm);
  const plateMesh = new THREE.Mesh(plateGeom, [
    sideMat,
    sideMat,
    topMat,
    sideMat,
    sideMat,
    sideMat,
  ]);
  plateMesh.position.set(0, -thickness * 0.5 - 0.08, 0);
  group.add(plateMesh);

  // Bambu-style front pull tab centered at the front (+Z) edge
  const tabW = Math.min(54, sizeMm * 0.22);
  const tabD = 12;
  const tabGeom = new THREE.BoxGeometry(tabW, thickness * 0.85, tabD);
  const tabMesh = new THREE.Mesh(tabGeom, sideMat);
  tabMesh.position.set(0, -thickness * 0.5 - 0.15, sizeMm * 0.5 + tabD * 0.5 - 0.5);
  group.add(tabMesh);

  // Subtle drop shadow plane underneath plate
  const shadowGeom = new THREE.PlaneGeometry(sizeMm * 1.06, sizeMm * 1.06);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: palette.shadowColor,
    transparent: true,
    opacity: palette.shadowOpacity,
    depthWrite: false,
  });
  const shadowMesh = new THREE.Mesh(shadowGeom, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, -thickness - 0.25, 0);
  group.add(shadowMesh);

  // Subtle Bambu-style XYZ origin triad at front-left corner of plate
  const axisLen = Math.min(28, sizeMm * 0.12);
  const originX = -sizeMm * 0.5 + 2;
  const originZ = sizeMm * 0.5 - 2;
  const originY = 0.25;

  const makeAxis = (to: [number, number, number], color: string) => {
    const g = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(originX, originY, originZ),
      new THREE.Vector3(originX + to[0], originY + to[1], originZ + to[2]),
    ]);
    return new THREE.Line(g, new THREE.LineBasicMaterial({ color }));
  };
  group.add(makeAxis([axisLen, 0, 0], '#e05252')); // +X (red)
  group.add(makeAxis([0, 0, -axisLen], '#4caf50')); // +Y in G-code = -Z in Three (green)
  group.add(makeAxis([0, axisLen, 0], '#3b82f6')); // +Z up (blue)

  return group;
}

function disposeGroup(group: THREE.Group) {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if ('map' in m && m.map instanceof THREE.Texture) {
          m.map.dispose();
        }
        m.dispose();
      }
    }
  });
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
  const plateGroupRef = useRef<THREE.Group | null>(null);
  const plateSizeRef = useRef<number>(256);
  const bgModeRef = useRef<ViewportBgMode>(settings.bgMode);

  const rebuildPlate = (scene: THREE.Scene, sizeMm: number, bgMode: ViewportBgMode) => {
    if (plateGroupRef.current) {
      scene.remove(plateGroupRef.current);
      disposeGroup(plateGroupRef.current);
      plateGroupRef.current = null;
    }
    const plate = buildBuildPlateGroup(sizeMm, bgMode);
    scene.add(plate);
    plateGroupRef.current = plate;
  };

  // Initialize Three.js scene once (transparent renderer so CSS studio gradient backdrop shines cleanly)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.5, 4000);
    camera.position.set(170, 145, 200);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.screenSpacePanning = true;
    controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.PAN,
    };
    controls.maxDistance = 2200;
    controls.minDistance = 8;
    controls.target.set(0, 22, 0);
    controls.update();
    controlsRef.current = controls;

    // Initial 256×256mm Bambu build plate
    rebuildPlate(scene, 256, settings.bgMode);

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
      if (plateGroupRef.current) {
        disposeGroup(plateGroupRef.current);
      }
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

  // Update build plate palette when switching background theme
  useEffect(() => {
    bgModeRef.current = settings.bgMode;
    const scene = sceneRef.current;
    if (!scene) return;
    rebuildPlate(scene, plateSizeRef.current, settings.bgMode);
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

    // Fit build plate size (default Bambu 256mm, expand cleanly for larger plates like 300/350mm)
    const sizeX = Math.max(10, bounds.maxX - bounds.minX);
    const sizeY = Math.max(10, bounds.maxY - bounds.minY);
    const sizeZ = Math.max(5, bounds.maxZ - bounds.minZ);
    const maxFootprint = Math.max(sizeX, sizeY);
    const plateSize = Math.max(256, Math.ceil((maxFootprint * 1.35) / 50) * 50);
    plateSizeRef.current = plateSize;
    rebuildPlate(scene, plateSize, bgModeRef.current);

    // Auto-frame camera nicely at Bambu Studio isometric-like 3/4 angle
    const radius = Math.max(15, 0.5 * Math.hypot(sizeX, sizeY, sizeZ));
    const dist = (radius / Math.sin((camera.fov * Math.PI) / 360)) * 1.15;
    controls.target.set(0, sizeZ * 0.44, 0);
    camera.position.set(dist * 0.66, sizeZ * 0.44 + dist * 0.5, dist * 0.78);
    camera.near = Math.max(0.1, radius * 0.005);
    camera.far = Math.max(2400, dist * 12);
    camera.updateProjectionMatrix();
    controls.update();
  }, [model]);

  return <div ref={containerRef} className="viewport-canvas" />;
}
