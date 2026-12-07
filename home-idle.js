// The imported model has one textured mesh. These paths trace its eyes in
// a front projection of the original, uncentered model.
const eyePaths = [
  "M62 305 C75 305 79 301 84 295 C103 276 155 278 174 290 C181 295 183 301 187 309 C181 324 178 347 167 360 C156 371 126 371 113 366 C101 361 95 349 90 337 C83 332 82 321 62 308 Z",
  "M257 307 C265 289 286 279 320 280 C347 280 363 290 371 299 C378 303 384 303 387 306 C371 317 365 331 357 342 C349 355 339 365 328 368 C308 372 289 367 281 359 C270 348 264 327 257 307 Z",
];

const eyeBand = { width: 450, height: 102, top: 274, originY: 1050, scale: 1000 };

function eyeMask(THREE) {
  const canvas = document.createElement("canvas");
  canvas.width = eyeBand.width;
  canvas.height = eyeBand.height;
  const context = canvas.getContext("2d");
  context.translate(0, -eyeBand.top);
  context.fillStyle = "white";
  for (const outline of eyePaths) context.fill(new Path2D(outline));
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

function smoothUnit(value) {
  return value * value * (3 - 2 * value);
}

export function attachHomeIdle(THREE, renderer, figure) {
  const breath = { value: 0 };
  const blink = { value: 0 };
  const lidMask = { value: eyeMask(THREE) };
  const lidSkin = { value: new THREE.Color(0xfcefe3) };
  const cheekSkin = { value: new THREE.Color(0xfae9df) };
  const lashColor = { value: new THREE.Color(0x2c2224) };
  const gaze = { value: new THREE.Vector2() };
  const headRotation = { value: new THREE.Matrix3() };
  const headAngles = new THREE.Euler(0, 0, 0, "YXZ");
  const headMatrix = new THREE.Matrix4();

  // Reproject the original color map once so gaze can cross its UV seams.
  const { width, height, top, originY, scale } = eyeBand;
  const eyeTexture = new THREE.WebGLRenderTarget(width, height, { depthBuffer: true });
  const eyeScene = new THREE.Scene();
  const eyeCamera = new THREE.OrthographicCamera(
    -width / (2 * scale), width / (2 * scale),
    (originY - top) / scale, (originY - top - height) / scale, .76, .91,
  );
  eyeCamera.position.z = 1;

  figure.updateMatrixWorld(true);
  figure.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.material.isMeshStandardMaterial) return;
    const toFigure = mesh.matrixWorld.clone();
    const fromFigure = toFigure.clone().invert();
    const eyeSource = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({
      map: mesh.material.map,
      toneMapped: false,
    }));
    eyeSource.matrixAutoUpdate = false;
    eyeSource.matrix.copy(toFigure);
    eyeScene.add(eyeSource);

    mesh.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        zimaBreath: breath, zimaBlink: blink, zimaLidMask: lidMask, zimaLidSkin: lidSkin,
        zimaCheekSkin: cheekSkin, zimaLash: lashColor,
        zimaToFigure: { value: toFigure }, zimaFromFigure: { value: fromFigure },
        zimaEyes: { value: eyeTexture.texture }, zimaGaze: gaze, zimaHeadRotation: headRotation,
      });
      shader.vertexShader = /* glsl */`
        uniform float zimaBreath;
        uniform mat4 zimaToFigure;
        uniform mat4 zimaFromFigure;
        uniform mat3 zimaHeadRotation;
        varying vec3 vZimaRest;
      ` + shader.vertexShader.replace("#include <beginnormal_vertex>", /* glsl */`
        #include <beginnormal_vertex>
        vZimaRest = (zimaToFigure * vec4(position, 1.0)).xyz;
        // Blend the head rotation through the neck and the long side strands.
        float sideHair = smoothstep(.17, .25, abs(vZimaRest.x)) * smoothstep(.42, .64, vZimaRest.y);
        float head = max(smoothstep(.584, .635, vZimaRest.y), sideHair);
        vec3 restNormal = mat3(zimaToFigure) * objectNormal;
        objectNormal += mat3(zimaFromFigure) * ((zimaHeadRotation * restNormal - restNormal) * head);
      `).replace("#include <begin_vertex>", /* glsl */`
        #include <begin_vertex>
        float chest = smoothstep(.42, .55, vZimaRest.y) * (1.0 - smoothstep(.61, .69, vZimaRest.y));
        chest *= 1.0 - smoothstep(.085, .18, abs(vZimaRest.x));
        vec3 breathOffset = vec3(vZimaRest.x * .036, .007, (vZimaRest.z + .08) * .040);
        vec3 fromNeck = vZimaRest - vec3(0.0, .612, .063);
        vec3 headOffset = (zimaHeadRotation * fromNeck - fromNeck) * head;
        transformed += mat3(zimaFromFigure) * (headOffset + breathOffset * chest * zimaBreath);
      `);
      shader.fragmentShader = /* glsl */`
        uniform float zimaBlink;
        uniform sampler2D zimaEyes;
        uniform vec2 zimaGaze;
        uniform sampler2D zimaLidMask;
        uniform vec3 zimaLidSkin;
        uniform vec3 zimaCheekSkin;
        uniform vec3 zimaLash;
        varying vec3 vZimaRest;
      ` + shader.fragmentShader.replace("#include <map_fragment>", /* glsl */`
        #include <map_fragment>
        vec2 face = vec2(${(width / 2).toFixed(1)}, ${originY.toFixed(1)}) + vZimaRest.xy * vec2(${scale.toFixed(1)}, -${scale.toFixed(1)});
        if (vZimaRest.z > .09 && vZimaRest.z < .202 && face.y > ${top.toFixed(1)} && face.y < ${(top + height).toFixed(1)}) {
          vec2 bandSize = vec2(${width.toFixed(1)}, ${height.toFixed(1)});
          vec2 maskUv = (face - vec2(0.0, ${top.toFixed(1)})) / bandSize;
          maskUv.y = 1.0 - maskUv.y;
          float mask = texture2D(zimaLidMask, maskUv).a * (1.0 - smoothstep(.184, .202, vZimaRest.z));
          float alongEye = face.x < 225.0 ? (face.x - 130.0) / 54.0 : (320.0 - face.x) / 54.0;
          float upperLid = 291.0 + 16.0 * alongEye * alongEye - 3.0 * alongEye;
          if (mask > .001 && dot(zimaGaze, zimaGaze) > .001) {
            // Pin the eye outline and fade the displacement before it reaches the lashes.
            float irisX = face.x < 225.0 ? (face.x - 136.0) / 46.0 : (face.x - 312.0) / 46.0;
            float aperture = (1.0 - smoothstep(.67, 1.0, abs(irisX)))
              * smoothstep(upperLid + 6.0, upperLid + 22.0, face.y)
              * (1.0 - smoothstep(350.0, 368.0 - 6.0 * irisX * irisX, face.y));
            vec2 shift = zimaGaze * vec2(8.0, -7.0) * aperture / bandSize;
            vec4 eyes = texture2D(zimaEyes, maskUv - shift);
            float keepLashes = smoothstep(.03, .11, min(diffuseColor.b, eyes.b));
            float gazeBlend = keepLashes * smoothstep(0.0, .16, aperture) * smoothstep(.02, .15, length(zimaGaze));
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * eyes.rgb, mask * eyes.a * gazeBlend);
          }
          if (mask > .001 && zimaBlink > .001) {
            float closedLid = 337.0 + 8.0 * alongEye * alongEye - 3.0 * alongEye;
            float lidY = mix(upperLid, closedLid, zimaBlink);
            float fadeIn = smoothstep(0.0, .17, zimaBlink);
            float underLid = 1.0 - smoothstep(lidY - .8, lidY + .8, face.y);
            float closed = smoothstep(.78, .985, zimaBlink);
            float coverage = mix(underLid, 1.0, closed);
            vec3 skin = mix(zimaLidSkin, zimaCheekSkin, smoothstep(286.0, 370.0, face.y));
            diffuseColor.rgb = mix(diffuseColor.rgb, skin, mask * coverage * fadeIn);

            float taper = 1.0 - smoothstep(.65, 1.02, abs(alongEye));
            float lashWidth = 1.0 + 2.1 * taper;
            float lash = 1.0 - smoothstep(lashWidth - .6, lashWidth + .6, abs(face.y - lidY));
            diffuseColor.rgb = mix(diffuseColor.rgb, zimaLash, lash * mask * taper * fadeIn);
          }
        }
      `);
    };
  });

  function captureEyes() {
    const previousTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(eyeTexture);
    renderer.render(eyeScene, eyeCamera);
    renderer.setRenderTarget(previousTarget);
  }

  const closeTime = 68;
  const holdTime = 42;
  const openTime = 112;
  const blinkDuration = closeTime + holdTime + openTime;
  let nextBlink = 1250 + Math.random() * 750;
  let isSecondBlink = false;

  function setPose(time, moving, eyesX = 0, eyesY = 0, headX = 0, headY = 0) {
    gaze.value.set(eyesX, eyesY);
    headAngles.set(headY * .145, headX * .22, -headX * .025);
    headRotation.value.setFromMatrix4(headMatrix.makeRotationFromEuler(headAngles));
    breath.value = moving ? (1 - Math.cos(time / 4600 * Math.PI * 2)) / 2 : 0;
    blink.value = 0;
    if (!moving || time < nextBlink) return;

    const elapsed = time - nextBlink;
    if (elapsed < closeTime) {
      blink.value = smoothUnit(elapsed / closeTime);
    } else if (elapsed < closeTime + holdTime) {
      blink.value = 1;
    } else if (elapsed < blinkDuration) {
      blink.value = 1 - smoothUnit((elapsed - closeTime - holdTime) / openTime);
    } else {
      isSecondBlink = !isSecondBlink && Math.random() < .18;
      nextBlink = time + (isSecondBlink ? 115 : 2300 + Math.random() * 2600);
    }
  }

  return { setPose, captureEyes };
}
