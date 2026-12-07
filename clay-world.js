// 浅色黏土城市：实时 three.js 建模（几何体拼装 + 柔光 + 阴影），
// 作为整站背景铺在内容卡片之下，覆盖首页 / 课件工坊 / 探索空间三个视图。
import * as THREE from "three";
import { RoundedBoxGeometry } from "/vendor/three/geometries/RoundedBoxGeometry.js";

const CLAY = {
  paper: 0xf6f8fa,
  light: 0xeef1f5,
  mid: 0xe4e9ef,
  deep: 0xd7dee6,
  shade: 0xc9d2dc,
  road: 0xe0e5eb,
  line: 0xffffff,
  accent: 0xa9d4ee,
  accentDeep: 0x7fbde4,
  leaf: 0xe7edf3,
};

let renderer;
let scene;
let camera;
let clock;
let frame = 0;
let running = false;
let pointerX = 0;
let pointerY = 0;
let smoothX = 0;
let smoothY = 0;

const geometries = new Map();
const materials = new Map();

function clayMaterial(color, extra = {}) {
  const key = `${color}|${JSON.stringify(extra)}`;
  if (!materials.has(key)) {
    materials.set(key, new THREE.MeshStandardMaterial({
      color,
      roughness: 0.92,
      metalness: 0,
      flatShading: false,
      ...extra,
    }));
  }
  return materials.get(key);
}

function roundedBox(width, height, depth, radius = 0.08) {
  const key = `${width}|${height}|${depth}|${radius}`;
  if (!geometries.has(key)) {
    const seg = radius > 0 ? 3 : 1;
    geometries.set(key, new RoundedBoxGeometry(width, height, depth, seg, Math.min(radius, width / 2, height / 2, depth / 2)));
  }
  return geometries.get(key);
}

function block({ x, y = 0, z, w, h, d, r = 0.08, color = CLAY.mid, cast = true, receive = true }) {
  const mesh = new THREE.Mesh(roundedBox(w, h, d, r), clayMaterial(color));
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  scene.add(mesh);
  return mesh;
}

/* ---------------- 场景拼装 ---------------- */

function buildGround() {
  // 大地：整块浅色板，接收阴影
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), clayMaterial(CLAY.light, { roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0;
  ground.receiveShadow = true;
  scene.add(ground);

  // 马路（沿 x 走向，带一点下沉感）
  block({ x: 0, y: 0.01, z: 0.6, w: 46, h: 0.06, d: 5.6, r: 0.02, color: CLAY.road, cast: false });

  // 中央虚线
  for (let x = -21; x <= 21; x += 2.6) {
    block({ x, y: 0.07, z: 0.6, w: 1.1, h: 0.02, d: 0.12, r: 0.01, color: CLAY.line, cast: false });
  }

  // 斑马线
  for (let i = 0; i < 7; i += 1) {
    block({ x: -1.2 + i * 0.62, y: 0.08, z: 3.9, w: 0.3, h: 0.02, d: 3.4, r: 0.01, color: 0xfbfcfe, cast: false });
  }

  // 两侧人行道（略微抬高）
  block({ x: 0, y: 0.02, z: -3.4, w: 46, h: 0.16, d: 1.6, r: 0.05, color: CLAY.paper, cast: false });
  block({ x: 0, y: 0.02, z: 4.9, w: 46, h: 0.16, d: 1.6, r: 0.05, color: CLAY.paper, cast: false });
}

function buildBookStack(x, z, scale = 1, baseColor = CLAY.mid) {
  const layers = [
    { w: 2.5, h: 0.55, d: 1.8, c: baseColor },
    { w: 2.2, h: 0.42, d: 1.6, c: CLAY.light },
    { w: 1.8, h: 0.5, d: 1.35, c: baseColor },
  ];
  let y = 0.16;
  layers.forEach((layer, index) => {
    block({ x, y, z, w: layer.w * scale, h: layer.h * scale, d: layer.d * scale, r: 0.06, color: layer.c });
    // 书页线
    if (index < 2) {
      const count = 3;
      for (let i = 0; i < count; i += 1) {
        block({
          x: x - layer.w * scale / 2 + (i + 1) * (layer.w * scale / (count + 1)),
          y: y + layer.h * scale + 0.001,
          z,
          w: 0.03,
          h: 0.012,
          d: layer.d * scale * 0.86,
          r: 0.004,
          color: CLAY.shade,
          cast: false,
        });
      }
    }
    y += layer.h * scale + 0.02;
  });
}

function buildTower(x, z, { w = 1.6, h = 3.4, d = 1.6, color = CLAY.mid } = {}) {
  block({ x, y: 0.16, z, w: w + 0.18, h: 0.22, d: d + 0.18, r: 0.06, color: CLAY.paper });
  block({ x, y: 0.36, z, w, h, d, r: 0.09, color });
}

function buildTree(x, z, scale = 1) {
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.05 * scale, 0.07 * scale, 0.55 * scale, 10), clayMaterial(CLAY.shade));
  trunk.position.set(x, 0.16 + 0.27 * scale, z);
  trunk.castShadow = true;
  scene.add(trunk);

  const canopy = new THREE.Group();
  const puffs = [
    { r: 0.42, y: 0.78, x: 0, z: 0 },
    { r: 0.3, y: 0.95, x: -0.22, z: 0.08 },
    { r: 0.26, y: 0.9, x: 0.24, z: -0.1 },
  ];
  puffs.forEach((puff) => {
    const sphere = new THREE.Mesh(new THREE.IcosahedronGeometry(puff.r * scale, 3), clayMaterial(CLAY.leaf));
    sphere.position.set(puff.x * scale, puff.y * scale, puff.z * scale);
    sphere.castShadow = true;
    canopy.add(sphere);
  });
  canopy.position.set(x, 0.16, z);
  scene.add(canopy);
}

function buildCar(x, z, color = 0xf9fbfd, flip = 1) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(roundedBox(1.34, 0.34, 0.62, 0.1), clayMaterial(color));
  body.position.y = 0.24;
  body.castShadow = true;
  group.add(body);

  const cabin = new THREE.Mesh(roundedBox(0.66, 0.3, 0.54, 0.1), clayMaterial(0xeaf0f6));
  cabin.position.set(-0.06 * flip, 0.5, 0);
  cabin.castShadow = true;
  group.add(cabin);

  const wheelGeometry = new THREE.CylinderGeometry(0.11, 0.11, 0.1, 14);
  [[-0.42, 0.34], [0.42, 0.34], [-0.42, -0.34], [0.42, -0.34]].forEach(([wx, wz]) => {
    const wheel = new THREE.Mesh(wheelGeometry, clayMaterial(CLAY.shade));
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(wx, 0.11, wz);
    wheel.castShadow = true;
    group.add(wheel);
  });

  group.position.set(x, 0.06, z);
  scene.add(group);
}

function buildShop(x, z) {
  const group = new THREE.Group();
  // 主体
  const body = new THREE.Mesh(roundedBox(2.9, 1.7, 1.9, 0.1), clayMaterial(CLAY.paper));
  body.position.y = 0.95;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 橱窗
  const window = new THREE.Mesh(roundedBox(2.3, 0.62, 0.06, 0.04), clayMaterial(0xdfe8f1));
  window.position.set(0, 1.05, 0.98);
  group.add(window);

  // 雨棚：交替色条
  for (let i = 0; i < 7; i += 1) {
    const stripe = new THREE.Mesh(roundedBox(0.44, 0.1, 0.9, 0.03), clayMaterial(i % 2 === 0 ? 0xcfe6f6 : 0xf7fafd));
    stripe.position.set(-1.32 + i * 0.44, 1.86, 0.72);
    stripe.rotation.x = -0.24;
    stripe.castShadow = true;
    group.add(stripe);
  }

  // 招牌（canvas 贴图写字）
  const signCanvas = document.createElement("canvas");
  signCanvas.width = 512;
  signCanvas.height = 160;
  const signContext = signCanvas.getContext("2d");
  signContext.fillStyle = "#f2f6fa";
  signContext.fillRect(0, 0, 512, 160);
  signContext.fillStyle = "#b9c4d1";
  signContext.font = "700 92px Inter, system-ui, sans-serif";
  signContext.textAlign = "center";
  signContext.textBaseline = "middle";
  signContext.fillText("zima", 256, 86);
  const signTexture = new THREE.CanvasTexture(signCanvas);
  signTexture.colorSpace = THREE.SRGBColorSpace;
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 0.6),
    new THREE.MeshStandardMaterial({ map: signTexture, roughness: 0.95, metalness: 0 }),
  );
  sign.position.set(0, 2.16, 0.86);
  group.add(sign);

  group.position.set(x, 0.16, z);
  group.rotation.y = -0.06;
  scene.add(group);
}

function buildBench(x, z) {
  block({ x, y: 0.16, z, w: 1.5, h: 0.09, d: 0.42, r: 0.04, color: CLAY.paper });
  block({ x, y: 0.16, z: z + 0.18, w: 1.5, h: 0.3, d: 0.08, r: 0.03, color: CLAY.paper });
  [-0.55, 0.55].forEach((dx) => {
    block({ x: x + dx, y: 0.16, z, w: 0.1, h: 0.26, d: 0.36, r: 0.03, color: CLAY.deep });
  });
}

function buildLamp(x, z) {
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.5, 8), clayMaterial(CLAY.deep));
  pole.position.set(x, 0.16 + 0.75, z);
  pole.castShadow = true;
  scene.add(pole);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), clayMaterial(0xffffff, { emissive: 0xdfeefb, emissiveIntensity: 0.55 }));
  head.position.set(x, 0.16 + 1.52, z);
  scene.add(head);
}

function buildCity() {
  buildGround();

  // 左侧书堆街区
  buildBookStack(-7.6, -5.4, 1.25, CLAY.mid);
  buildBookStack(-7.2, -2.2, 0.95, CLAY.light);
  buildTower(-4.6, -6.4, { w: 1.5, h: 2.6, d: 1.5, color: CLAY.mid });
  buildTower(-10.4, -3.2, { w: 1.9, h: 3.6, d: 1.9, color: CLAY.light });

  // 右侧楼群
  buildTower(6.2, -6.6, { w: 1.7, h: 3.1, d: 1.7, color: CLAY.mid });
  buildTower(9.1, -4.2, { w: 1.5, h: 2.4, d: 1.5, color: CLAY.light });
  buildBookStack(8.4, -1.6, 1.05, CLAY.mid);

  // 远景（雾里）
  for (let i = 0; i < 6; i += 1) {
    const x = -14 + i * 5.6;
    buildTower(x, -12.5, { w: 1.8 + (i % 3) * 0.4, h: 2.2 + (i % 4) * 0.9, d: 1.8, color: i % 2 ? CLAY.light : CLAY.mid });
  }

  // 小店 + 街具
  buildShop(-4.2, -1.1);
  buildTree(-2.6, -2.4, 1.15);
  buildTree(4.4, -2.2, 1.0);
  buildTree(-9.6, 2.2, 0.85);
  buildTree(10.2, 1.6, 0.9);
  buildBench(2.6, 4.6);
  buildLamp(-1.6, 4.9);
  buildLamp(6.4, 4.7);

  // 车
  buildCar(-6.2, 1.9, 0xf9fbfd, 1);
  buildCar(5.4, -1.4, 0xf6f9fc, -1);
  buildCar(12.4, 2.1, 0xfbfdff, 1);
}

/* ---------------- 相机与循环 ---------------- */

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;
  if (!width || !height) return;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  // 竖屏时把相机拉远，保证城市仍然铺满
  const portrait = width / height < 1;
  camera.fov = portrait ? 34 : 26;
  camera.updateProjectionMatrix();
}

function tick() {
  frame = requestAnimationFrame(tick);
  const t = clock.getElapsedTime();
  smoothX += (pointerX - smoothX) * 0.04;
  smoothY += (pointerY - smoothY) * 0.04;
  camera.position.set(10.5 + smoothX * 1.2, 9.4 + smoothY * 0.6, 15.5 - smoothX * 0.7);
  camera.lookAt(0, 1.35, 0.4);
  // 极慢的整体呼吸，让画面不是死的
  scene.rotation.y = Math.sin(t * 0.05) * 0.006;
  renderer.render(scene, camera);
}

export function startClayWorld(canvas) {
  if (running) return;
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.setClearAlpha(0);

  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xeef1f5, 52, 104);
  clock = new THREE.Clock();

  camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  camera.position.set(10.5, 9.4, 15.5);
  camera.lookAt(0, 1.35, 0.4);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xd2dce8, 0.95));

  const key = new THREE.DirectionalLight(0xffffff, 2.6);
  key.position.set(7, 13, 9);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -18;
  key.shadow.camera.right = 18;
  key.shadow.camera.top = 18;
  key.shadow.camera.bottom = -18;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 50;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.02;
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xe6f0fa, 0.55);
  fill.position.set(-9, 6, -7);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xffffff, 0.35);
  rim.position.set(-4, 3, 12);
  scene.add(rim);

  buildCity();
  resize();

  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", (event) => {
    pointerX = (event.clientX / window.innerWidth) * 2 - 1;
    pointerY = (event.clientY / window.innerHeight) * 2 - 1;
  }, { passive: true });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else if (!frame) {
      clock.start();
      tick();
    }
  });

  running = true;
  tick();
}

export function stopClayWorld() {
  cancelAnimationFrame(frame);
  frame = 0;
  running = false;
}
