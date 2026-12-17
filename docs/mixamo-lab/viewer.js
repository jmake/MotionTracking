// viewer.js - FBX viewer split into small reusable functions.
// Requires an import map for "three" and "three/addons/".
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const DEFAULTS = {
  modelUrl: 'https://raw.githubusercontent.com/jmake/MotionTracking/main/models/model_1.fbx',
  modelHeight: 1.8,
  background: 0x1e1e1e,
  cameraPosition: [0, 1, 3],
  target: [0, 0.9, 0],
  lights: { ambient: 1.3, hemisphere: 1.2, key: 2, fill: 1 },
};

/* ---------------- Status line ---------------- */

export function createStatus(element) {
  return (text) => { element.textContent = text; };
}

/* ---------------- Scene building blocks ---------------- */

export function createScene(background) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(background);
  return scene;
}

export function createCamera(position, aspect = innerWidth / innerHeight) {
  const camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 1000);
  camera.position.set(...position);
  return camera;
}

export function createRenderer(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(devicePixelRatio);
  renderer.setSize(innerWidth, innerHeight);
  container.appendChild(renderer.domElement);
  return renderer;
}

export function createControls(camera, domElement, target) {
  const controls = new OrbitControls(camera, domElement);
  controls.target.set(...target);
  controls.update();
  return controls;
}

export function addLights(scene, lights) {
  const ambient = new THREE.AmbientLight(0xffffff, lights.ambient);
  const hemisphere = new THREE.HemisphereLight(0xffffff, 0x777777, lights.hemisphere);
  const key = new THREE.DirectionalLight(0xffffff, lights.key);
  key.position.set(2, 4, 3);
  const fill = new THREE.DirectionalLight(0xffffff, lights.fill);
  fill.position.set(-2, 3, -3);
  scene.add(ambient, hemisphere, key, fill);
}

export function addGrid(scene, size = 10, divisions = 10) {
  scene.add(new THREE.GridHelper(size, divisions));
}

export function enableResize(camera, renderer) {
  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
  });
}

export function startRenderLoop(renderer, scene, camera, controls) {
  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
  });
}

export function createViewer(container, options = {}) {
  const o = { ...DEFAULTS, ...options };
  const scene = createScene(o.background);
  const camera = createCamera(o.cameraPosition);
  const renderer = createRenderer(container);
  const controls = createControls(camera, renderer.domElement, o.target);
  addLights(scene, o.lights);
  addGrid(scene);
  enableResize(camera, renderer);
  startRenderLoop(renderer, scene, camera, controls);
  return { scene, camera, renderer, controls };
}

/* ---------------- Model data ---------------- */

export async function downloadBuffer(url, onProgress = () => {}) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const total = +res.headers.get('Content-Length') || 0;
  const reader = res.body.getReader();
  const chunks = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress(loaded, total);
  }
  const all = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) { all.set(chunk, offset); offset += chunk.length; }
  return all.buffer;
}

export function base64ToBuffer(base64) {
  const bin = atob(base64.trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

export async function loadBufferWithFallback(url, fallbackBase64, onStatus = () => {}) {
  try {
    const buffer = await downloadBuffer(url, (loaded, total) => {
      onStatus('Downloading model... ' + (total
        ? Math.round(loaded / total * 100) + '%'
        : (loaded / 1e6).toFixed(1) + ' MB'));
    });
    return { buffer, source: 'GitHub' };
  } catch (err) {
    if (!fallbackBase64) throw err;
    onStatus('GitHub blocked. Using embedded copy...');
    await new Promise((r) => setTimeout(r, 50)); // let the status paint
    return { buffer: base64ToBuffer(fallbackBase64), source: 'embedded copy' };
  }
}

/* ---------------- Model processing ---------------- */

export function parseFbx(buffer) {
  return new FBXLoader().parse(buffer, '');
}

export function normalizeModel(model, height) {
  const box = new THREE.Box3().setFromObject(model);
  model.scale.setScalar(height / box.getSize(new THREE.Vector3()).y);
  box.setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  model.position.x -= center.x;
  model.position.z -= center.z;
  model.position.y -= box.min.y;
}

export function addMissingNormals(model) {
  model.traverse((o) => {
    if (!o.isMesh || o.geometry.attributes.normal) return;
    o.geometry = mergeVertices(o.geometry); // share vertices so shading is smooth
    o.geometry.computeVertexNormals();
  });
}

export function fixMaterials(model) {
  model.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (m.color && m.color.r + m.color.g + m.color.b < 0.3 && !m.map) m.color.set(0xcccccc);
      m.side = THREE.DoubleSide;
    }
  });
}

export function addModelToScene(scene, buffer, height) {
  const model = parseFbx(buffer);
  normalizeModel(model, height);
  addMissingNormals(model);
  fixMaterials(model);
  scene.add(model);
  return model;
}

/* ---------------- Bones ---------------- */

export function getBoneHierarchy(root) {
  const entries = [];
  (function walk(object, depth) {
    let next = depth;
    if (object.isBone) { entries.push({ name: object.name, depth }); next = depth + 1; }
    object.children.forEach((child) => walk(child, next));
  })(root, 0);
  return entries;
}

export function formatBoneHierarchy(entries) {
  return entries.map((e) => '  '.repeat(e.depth) + e.name).join('\n');
}

export function showBonePanel(panel, entries) {
  panel.textContent = 'BONE HIERARCHY (' + entries.length + ')\n' + formatBoneHierarchy(entries);
  panel.style.display = 'block';
  addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'b') panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
  });
}

/* ---------------- App entry point ---------------- */

export async function initApp(options) {
  const o = { ...DEFAULTS, ...options };
  const status = createStatus(o.statusEl);
  try {
    status('Scene ready. Downloading model...');
    const viewer = createViewer(o.container, o); // scene renders immediately
    const { buffer, source } = await loadBufferWithFallback(o.modelUrl, o.fallbackBase64, status);
    const model = addModelToScene(viewer.scene, buffer, o.modelHeight);
    const bones = getBoneHierarchy(model);
    status('Model loaded from ' + source + '. Bones: ' + bones.length);
    showBonePanel(o.bonesEl, bones);
    return { ...viewer, model, bones };
  } catch (err) {
    status('Error: ' + (err && err.message ? err.message : String(err)));
  }
}
