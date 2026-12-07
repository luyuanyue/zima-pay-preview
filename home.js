import { attachHomeIdle } from "./home-idle.js";

// 人物已烘焙进首页背景图，3D 模型不再渲染（省掉 8.4MB 的 GLB 下载与 WebGL 开销）
const USE_HOME_MODEL = false;

// 面板缩放改由 CSS 合成层完成（见 sg-layout.css 第 6 节）：旧的 3D 透视逐帧写样式已停用
const USE_PERSPECTIVE = false;

const intro = document.getElementById("site-intro");
const stage = document.getElementById("home-stage");
const panels = [...stage.querySelectorAll(".home-panel")];
const character = stage.querySelector(".home-character");
const canvas = character.querySelector(".home-model");
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const perspectiveDuration = 560;
const scenePitch = 10;
const sceneYaw = 12;
const cardTime = getComputedStyle(stage).getPropertyValue("--card-duration").trim();
const cardDuration = parseFloat(cardTime) * (cardTime.endsWith("ms") ? 1 : 1000);
const cursor = { x: 0, y: 0 };
const origin = { x: 0, y: 0 };
const target = { x: 0, y: 0 };
const pointer = { x: 0, y: 0 };
let pointerPresent = false;
let pointedPanel = null;
let keyboardPanel = null;
let raisedPanel = null;
let modelStarted = false;
let model = null;
let frame = 0;
let perspectiveStart = -perspectiveDuration;
let perspectiveSpan = perspectiveDuration;
let cardWidthUpdateUntil = -1;
let idleFrame = 0;
let idleTime = 0;
let idleLastDraw = 0;

function panelFrom(element) {
  return element instanceof Element ? element.closest(".home-panel") : null;
}

function raisePanel() {
  const panel = pointedPanel ?? keyboardPanel;
  if (panel === raisedPanel) return;
  raisedPanel?.classList.remove("is-raised");
  raisedPanel = panel;
  raisedPanel?.classList.add("is-presenting", "is-raised");
  refreshCardWidths();
}

function refreshCardWidths() {
  if (!USE_PERSPECTIVE) return;
  cardWidthUpdateUntil = performance.now() + (reduceMotion.matches ? 0 : cardDuration + 50);
  if (!frame) frame = requestAnimationFrame(animatePerspective);
}

function updateCardCenters() {
  const stageStyle = getComputedStyle(stage);
  const originX = parseFloat(stageStyle.width) / 2;
  const originY = parseFloat(stageStyle.height) / 2;
  const centers = panels.map((panel) => {
    const layout = getComputedStyle(panel);
    return [
      parseFloat(layout.left) + parseFloat(layout.width) / 2 - originX,
      parseFloat(layout.top) + parseFloat(layout.height) / 2 - originY,
    ];
  });
  panels.forEach((panel, index) => {
    const [x, y] = centers[index];
    panel.style.setProperty("--card-center-x", `${x}px`);
    panel.style.setProperty("--card-center-y", `${y}px`);
  });
}

function fitCardWidths() {
  const openScale = Number(getComputedStyle(stage).getPropertyValue("--card-open-scale"));
  // Keep background widths stable and interpolate to the focused size.
  const poses = panels.map((panel) => {
    const layout = getComputedStyle(panel);
    const style = getComputedStyle(panel.firstElementChild);
    const pose = new DOMMatrixReadOnly(style.transform);
    const travel = Number(style.getPropertyValue("--card-travel"));
    const width = parseFloat(layout.width);
    const targetWidth = width * (1 + (openScale - 1) * travel);
    const scaleX = Number(panel.style.getPropertyValue("--card-width-scale")) || 1;
    const halfWidth = width / (2 * scaleX);
    const halfHeight = parseFloat(layout.height) / 2;
    const corners = [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, y]) => ({
      x: pose.m41 + y * halfHeight * pose.m21,
      w: pose.m44 + y * halfHeight * pose.m24,
      dx: x * halfWidth * pose.m11,
      dw: x * halfWidth * pose.m14,
    }));

    let lower = .5;
    let upper = 3;
    for (let i = 0; i < 16; i++) {
      const scale = (lower + upper) / 2;
      const projected = corners.map(({ x, w, dx, dw }) => (x + dx * scale) / (w + dw * scale));
      if (Math.max(...projected) - Math.min(...projected) < targetWidth) lower = scale;
      else upper = scale;
    }
    return { scale: ((lower + upper) / 2).toFixed(5), travel };
  });
  panels.forEach((panel, index) => {
    const { scale, travel } = poses[index];
    if (panel.style.getPropertyValue("--card-width-scale") !== scale) {
      panel.style.setProperty("--card-width-scale", scale);
    }
    if (travel === 0 && panel !== raisedPanel) panel.classList.remove("is-presenting");
  });
}

function paintPerspective(x, y) {
  stage.style.setProperty("--scene-pitch", `${-y * scenePitch}deg`);
  stage.style.setProperty("--scene-yaw", `${x * sceneYaw}deg`);
}

function animatePerspective(time) {
  const progress = Math.min((time - perspectiveStart) / perspectiveSpan, 1);
  const ease = 1 - (1 - progress) ** 3;
  cursor.x = origin.x + (target.x - origin.x) * ease;
  cursor.y = origin.y + (target.y - origin.y) * ease;

  // Advance to this frame before retargeting, even if several pointer events arrived.
  if (target.x !== pointer.x || target.y !== pointer.y) {
    origin.x = cursor.x;
    origin.y = cursor.y;
    target.x = pointer.x;
    target.y = pointer.y;
    perspectiveStart = time;
    perspectiveSpan = raisedPanel ? cardDuration : perspectiveDuration;
  }
  paintPerspective(cursor.x, cursor.y);
  if (stage.clientWidth) fitCardWidths();
  frame = time - perspectiveStart < perspectiveSpan || time < cardWidthUpdateUntil
    ? requestAnimationFrame(animatePerspective) : 0;
}

function aimPerspective(x, y) {
  if (!USE_PERSPECTIVE || reduceMotion.matches || (pointer.x === x && pointer.y === y)) return;
  pointer.x = x;
  pointer.y = y;
  stage.style.setProperty("--scene-target-pitch", `${-y * scenePitch}deg`);
  stage.style.setProperty("--scene-target-yaw", `${x * sceneYaw}deg`);
  refreshCardWidths();
}

window.addEventListener("pointermove", (event) => {
  if (event.pointerType === "touch" || !stage.clientWidth || document.documentElement.classList.contains("intro-pending")) return;
  pointedPanel = panelFrom(event.target);
  keyboardPanel = null;
  raisePanel();

  const bounds = stage.getBoundingClientRect();
  const x = 2 * (event.clientX - bounds.left) / bounds.width - 1;
  const y = 2 * (event.clientY - bounds.top) / bounds.height - 1;
  pointerPresent = true;
  aimPerspective(Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, y)));
}, { passive: true });

function clearPointer() {
  pointerPresent = false;
  pointedPanel = null;
  raisePanel();
  aimPerspective(0, 0);
}

window.addEventListener("pointerout", (event) => {
  if (event.pointerType !== "touch" && event.relatedTarget === null) clearPointer();
});
window.addEventListener("blur", clearPointer);

window.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !raisedPanel || !stage.clientWidth) return;
  keyboardPanel = pointedPanel = null;
  raisePanel();
});

stage.addEventListener("focusin", (event) => {
  const panel = panelFrom(event.target);
  if (!panel?.matches(":focus-visible")) return;
  pointedPanel = null;
  keyboardPanel = panel;
  raisePanel();
});

stage.addEventListener("focusout", () => {
  keyboardPanel = null;
  raisePanel();
});

function resetPerspective() {
  cancelAnimationFrame(frame);
  frame = 0;
  perspectiveStart = -perspectiveDuration;
  perspectiveSpan = perspectiveDuration;
  cursor.x = origin.x = target.x = pointer.x = 0;
  cursor.y = origin.y = target.y = pointer.y = 0;
  pointerPresent = false;
  stage.style.removeProperty("--scene-target-pitch");
  stage.style.removeProperty("--scene-target-yaw");
  paintPerspective(0, 0);
  if (stage.clientWidth) refreshCardWidths();
}

function animateCharacter(now) {
  if (!idleLastDraw || now - idleLastDraw >= 15) {
    const elapsed = idleLastDraw ? Math.min(now - idleLastDraw, 100) : 0;
    idleTime += elapsed;
    idleLastDraw = now;
    model.renderIdle(idleTime, true, elapsed);
  }
  idleFrame = requestAnimationFrame(animateCharacter);
}

function syncCharacterIdle() {
  if (model && character.dataset.model === "ready" && stage.clientWidth &&
      !document.hidden && !intro?.open && !reduceMotion.matches) {
    if (!idleFrame) idleFrame = requestAnimationFrame(animateCharacter);
    return;
  }
  cancelAnimationFrame(idleFrame);
  idleFrame = idleLastDraw = 0;
  if (reduceMotion.matches) model?.renderIdle(0, false);
}

reduceMotion.addEventListener("change", () => {
  resetPerspective();
  syncCharacterIdle();
});
document.addEventListener("visibilitychange", syncCharacterIdle);
intro?.addEventListener("close", syncCharacterIdle);

async function loadModel() {
  let renderer;
  try {
    const context = canvas.getContext("webgl2", { alpha: true, antialias: true });
    if (!context) {
      character.dataset.model = "fallback";
      return;
    }

    const [THREE, { GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
      import("three"),
      import("/vendor/three/loaders/GLTFLoader.js"),
      import("/vendor/three/libs/meshopt_decoder.module.js"),
    ]);
    renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.08;

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0xaeb9c5, 2.2));
    const key = new THREE.DirectionalLight(0xfff8f4, 2.55);
    key.position.set(-2, 3, 4);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 1.3);
    fill.position.set(3, 1, -2);
    scene.add(fill);

    const { scene: figure } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync("/zima-home.glb");
    const { setPose, captureEyes } = attachHomeIdle(THREE, renderer, figure);
    captureEyes();
    const bounds = new THREE.Box3().setFromObject(figure);
    const size = bounds.getSize(new THREE.Vector3());
    figure.position.sub(bounds.getCenter(new THREE.Vector3()));
    scene.add(figure);

    const camera = new THREE.PerspectiveCamera(32, 1, .02, 50);
    const fovTangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const eyeCenter = new THREE.Vector3(0, .726, .15).add(figure.position);
    const eyeProjection = new THREE.Vector3();
    const eyeAim = new THREE.Vector2();
    const headAim = new THREE.Vector2();
    const gazeTarget = new THREE.Vector2();
    let eyeLine = 0;
    let cameraDistance = 0;

    function positionCamera(x, y) {
      // Orbit away from the pointer so the body appears to turn toward it.
      camera.position.set(-x * size.y * .072, size.y * (.02 + y * .038), cameraDistance);
      camera.lookAt(0, 0, 0);
    }

    function draw() {
      if (!character.clientWidth || context.isContextLost()) return;
      renderer.render(scene, camera);
    }

    function resize() {
      const { clientWidth: width, clientHeight: height } = character;
      if (!width || !height) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      const span = Math.max(size.y / .94, size.x / (camera.aspect * .9));
      cameraDistance = span / (2 * fovTangent) + size.z * .34;
      camera.updateProjectionMatrix();
      positionCamera(0, 0);
      camera.updateMatrixWorld();
      eyeProjection.copy(eyeCenter).project(camera);
      eyeLine = -eyeProjection.y * character.getBoundingClientRect().height / stage.getBoundingClientRect().height;
      positionCamera(cursor.x, cursor.y);
      draw();
    }

    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault();
      character.dataset.model = "fallback";
      syncCharacterIdle();
    });
    canvas.addEventListener("webglcontextrestored", () => {
      captureEyes();
      resize();
      character.dataset.model = "ready";
      syncCharacterIdle();
    });
    model = {
      resize,
      renderIdle(time, moving, elapsed = 0) {
        if (moving) {
          gazeTarget.set(0, 0);
          if (pointerPresent) {
            gazeTarget.set(
              THREE.MathUtils.clamp(pointer.x * 1.35, -1, 1),
              THREE.MathUtils.clamp((pointer.y - eyeLine) * 1.12, -1, 1),
            );
          }
          eyeAim.lerp(gazeTarget, 1 - Math.exp(-elapsed / 65));
          headAim.lerp(gazeTarget, 1 - Math.exp(-elapsed / 145));
        } else {
          eyeAim.set(0, 0);
          headAim.set(0, 0);
        }
        positionCamera(cursor.x, cursor.y);
        setPose(time, moving, eyeAim.x, eyeAim.y, headAim.x, headAim.y);
        draw();
      },
    };
    resize();
    character.dataset.model = "ready";
    syncCharacterIdle();
  } catch (error) {
    renderer?.dispose();
    character.dataset.model = "fallback";
    console.warn("Zima 3D model could not be loaded", error);
  }
}

new ResizeObserver(() => {
  if (!stage.clientWidth) {
    pointedPanel = keyboardPanel = null;
    raisePanel();
    resetPerspective();
    syncCharacterIdle();
    return;
  }
  updateCardCenters();
  refreshCardWidths();
  if (!modelStarted) {
    modelStarted = true;
    if (USE_HOME_MODEL) loadModel();
  } else {
    model?.resize();
    syncCharacterIdle();
  }
}).observe(stage);
