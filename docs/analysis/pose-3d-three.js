import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

export function toThreeVector(lm) {
  return new THREE.Vector3(lm.x, -lm.y, -lm.z);
}

export function createThreeScene(container) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#0f172a");

  const width = Math.max(260, container.clientWidth);
  const height = Math.max(260, container.clientHeight);

  const camera = new THREE.PerspectiveCamera(45, width / height, 0.05, 50);
  camera.position.set(1.1, 0.35, 2.3);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(window.devicePixelRatio || 1);
  renderer.setSize(width, height);
  container.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = false;
  controls.target.set(0, 0, 0);
  controls.update();

  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
  dirLight.position.set(2, 3, 2);
  scene.add(dirLight);

  const grid = new THREE.GridHelper(2.4, 8, 0x334155, 0x1e293b);
  grid.position.y = -1.0;
  scene.add(grid);

  const axes = new THREE.AxesHelper(0.35);
  scene.add(axes);

  return { scene, camera, renderer, controls };
}

export function createSkeletonObjects(jointCount, connectionCount) {
  const group = new THREE.Group();
  const sphereGeom = new THREE.SphereGeometry(0.025, 14, 14);
  const joints = [];

  for (let i = 0; i < jointCount; i += 1) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xef4444 });
    const mesh = new THREE.Mesh(sphereGeom, mat);
    mesh.visible = false;
    group.add(mesh);
    joints.push(mesh);
  }

  const positions = new Float32Array(connectionCount * 2 * 3);
  const lineGeom = new THREE.BufferGeometry();
  lineGeom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const lineMat = new THREE.LineBasicMaterial({ color: 0x22c55e });
  const bones = new THREE.LineSegments(lineGeom, lineMat);
  bones.frustumCulled = false;
  group.add(bones);

  return { group, joints, bones };
}

export function createThree3DViewer(
  container,
  { connections, getColor, jointCount = 33, minVisibility = 0.5 }
) {
  const { scene, camera, renderer, controls } = createThreeScene(container);
  const skeleton = createSkeletonObjects(jointCount, connections.length);
  scene.add(skeleton.group);

  const defaultCamPos = camera.position.clone();
  const defaultTarget = controls.target.clone();

  function render() {
    renderer.render(scene, camera);
  }

  function resize() {
    const w = Math.max(260, container.clientWidth);
    const h = Math.max(260, container.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    render();
  }

  function update(worldLandmarks, selectedSet) {
    const posAttr = skeleton.bones.geometry.getAttribute("position");

    if (!worldLandmarks) {
      skeleton.joints.forEach((mesh) => {
        mesh.visible = false;
      });
      posAttr.array.fill(0);
      posAttr.needsUpdate = true;
      render();
      return;
    }

    const vectors = worldLandmarks.map(toThreeVector);

    skeleton.joints.forEach((mesh, idx) => {
      const lm = worldLandmarks[idx];
      const isVisible = (lm.visibility ?? 1) >= minVisibility;
      const isSelected = selectedSet.has(idx);

      mesh.visible = isVisible || isSelected;
      if (!mesh.visible) return;

      mesh.position.copy(vectors[idx]);
      mesh.scale.setScalar(isSelected ? 1.6 : 1.0);
      mesh.material.color.set(isSelected ? getColor(idx) : "#ef4444");
    });

    let offset = 0;
    for (const { start, end } of connections) {
      const a = worldLandmarks[start];
      const b = worldLandmarks[end];
      const show =
        (a.visibility ?? 1) >= minVisibility && (b.visibility ?? 1) >= minVisibility;

      if (show) {
        const va = vectors[start];
        const vb = vectors[end];
        posAttr.array[offset] = va.x;
        posAttr.array[offset + 1] = va.y;
        posAttr.array[offset + 2] = va.z;
        posAttr.array[offset + 3] = vb.x;
        posAttr.array[offset + 4] = vb.y;
        posAttr.array[offset + 5] = vb.z;
      } else {
        posAttr.array.fill(0, offset, offset + 6);
      }
      offset += 6;
    }
    posAttr.needsUpdate = true;
    render();
  }

  function resetView() {
    camera.position.copy(defaultCamPos);
    controls.target.copy(defaultTarget);
    controls.update();
    render();
  }

  controls.addEventListener("change", render);
  window.addEventListener("resize", resize);
  render();

  return { update, resetView, resize };
}
