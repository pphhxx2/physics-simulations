import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  ThirdPersonCamera,
  FirstPersonCamera,
  GodEyeCamera,
  CameraOcclusionFader,
} from './camera.js?v=hang2';
import { Player } from './player.js?v=mendel37';
import { buildCampusFromData } from './campus-builder.js?v=bounce1';
import { ExplorationUI, WallScoldCutscene, BasketballGame, SpeedLinesEffect, CoordGridOverlay } from './ui.js?v=basket20';
import { MendelTelescope } from './telescope.js?v=scope9';
import { NimbusController } from './nimbus.js?v=nimbus4';

const TiltShiftShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1280, 720) },
    uBlurAmount: { value: 1.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uBlurAmount;
    varying vec2 vUv;

    void main() {
      vec4 center = texture2D(tDiffuse, vUv);

      // 中央區域保持銳利，上下邊緣漸進移軸失焦（微縮模型景深感）
      float distFromFocus = abs(vUv.y - 0.48);
      float blurFactor = smoothstep(0.16, 0.48, distFromFocus) * uBlurAmount;

      vec3 color = center.rgb;
      if (blurFactor > 0.005) {
        vec2 texel = (1.0 / uResolution) * (3.2 * blurFactor);
        vec3 acc = center.rgb * 0.2;
        acc += texture2D(tDiffuse, vUv + vec2( texel.x,  0.0)).rgb * 0.1;
        acc += texture2D(tDiffuse, vUv + vec2(-texel.x,  0.0)).rgb * 0.1;
        acc += texture2D(tDiffuse, vUv + vec2( 0.0,  texel.y)).rgb * 0.1;
        acc += texture2D(tDiffuse, vUv + vec2( 0.0, -texel.y)).rgb * 0.1;
        acc += texture2D(tDiffuse, vUv + vec2( texel.x,  texel.y) * 0.85).rgb * 0.1;
        acc += texture2D(tDiffuse, vUv + vec2(-texel.x,  texel.y) * 0.85).rgb * 0.1;
        acc += texture2D(tDiffuse, vUv + vec2( texel.x, -texel.y) * 0.85).rgb * 0.1;
        acc += texture2D(tDiffuse, vUv + vec2(-texel.x, -texel.y) * 0.85).rgb * 0.1;
        color = mix(center.rgb, acc, clamp(blurFactor, 0.0, 1.0));
      }

      // 輕微暗角增強微縮沙盤聚焦感
      vec2 vigUv = vUv - 0.5;
      float vig = 1.0 - dot(vigUv, vigUv) * 0.22 * (0.4 + 0.6 * uBlurAmount);
      color *= vig;

      gl_FragColor = vec4(color, center.a);
    }
  `,
};

async function init() {
  const container = document.getElementById('app');
  const coordReadout = document.getElementById('coord-readout');
  const modeButtons = document.querySelectorAll('[data-view-mode]');
  const resetViewBtn = document.getElementById('reset-view-btn');
  const skinToggleBtn = document.getElementById('skin-toggle-btn');
  const controlsList = document.getElementById('hud-controls');

  // 1. 場景與黃昏微縮氛圍霧氣
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdec5a7);
  scene.fog = new THREE.FogExp2(0xdec5a7, 0.0021);

  // 2. 相機（FOV 40 強化微縮建築模型比例感）
  const camera = new THREE.PerspectiveCamera(
    40,
    window.innerWidth / window.innerHeight,
    0.25,
    900
  );

  // 3. 渲染器與移軸微縮後處理（限制像素比上限為 1.5 以兼顧清晰度與流暢度）
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  container.appendChild(renderer.domElement);

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  composer.setSize(window.innerWidth, window.innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  const tiltShiftPass = new ShaderPass(TiltShiftShader);
  tiltShiftPass.uniforms.uResolution.value.set(window.innerWidth, window.innerHeight);
  composer.addPass(tiltShiftPass);
  composer.addPass(new OutputPass());

  // 4. 微縮模型黃昏黃金時刻光影（低角度斜射長影 + 冷色暗部補光）
  const hemiLight = new THREE.HemisphereLight(0xffe6c2, 0x5c4636, 0.72);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xffca7a, 2.15);
  sunLight.position.set(125, 76, 95);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 420;
  sunLight.shadow.camera.left = -130;
  sunLight.shadow.camera.right = 130;
  sunLight.shadow.camera.top = 140;
  sunLight.shadow.camera.bottom = -140;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.028;
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(0x9bb8e8, 0.42);
  fillLight.position.set(-95, 55, -85);
  scene.add(fillLight);

  // 5. 從 data/campus.json 建構平鎮高中校園與 AABB 碰撞世界
  const {
    campusData,
    collisionWorld,
    basketballData,
    occludableMeshes,
    updateCampus,
    playableBounds,
  } = await buildCampusFromData(scene, 'data/campus.json?v=layout2');

  // 6. 建立角色
  const spawn = campusData.meta?.spawn ?? { x: 6, z: 74, facingAngle: Math.PI };
  const player = new Player({
    startX: spawn.x,
    startZ: spawn.z,
    walkSpeed: 13.5,
    runSpeed: 22,
    bounds: playableBounds,
  });
  player.facingAngle = spawn.facingAngle ?? Math.PI;
  player.group.rotation.y = player.facingAngle;
  scene.add(player.group);

  // 7. 探索互動 UI、圍牆彩蛋與籃球投籃小遊戲
  const explorationUI = new ExplorationUI(scene, campusData, player);
  const wallCutscene = new WallScoldCutscene(scene, camera, campusData, player);
  const basketballGame = new BasketballGame(scene, camera, basketballData, player, collisionWorld);
  const speedLines = new SpeedLinesEffect(document.getElementById('speed-lines-canvas'));
  new CoordGridOverlay(scene);
  const telescope = new MendelTelescope(scene, player, {
    camera,
    collisionWorld,
    isBlocked: () =>
      wallCutscene.active ||
      explorationUI.modalOpen ||
      player.isOnNimbus ||
      (explorationUI.enableLandmarks && explorationUI.nearbyLandmark),
  });

  const nimbus = new NimbusController(scene, player, {
    domElement: renderer.domElement,
    getViewMode: () => viewMode,
    isBlocked: () => wallCutscene.active || explorationUI.modalOpen || telescope.viewing,
    // 在籃框旁起跳舉手摸得到框時，Space 優先給灌籃，不召喚觔斗雲
    canSummon: () => !basketballGame.hoops.some((h) => basketballGame._canDunkOnHoop(h)),
  });

  wallCutscene.shouldIgnoreUseKey = () => telescope.viewing || telescope.isPlayerNear() || nimbus.active;
  const collide = (pos, radius) => collisionWorld.resolve(pos, radius, player.getCollisionFeetY());
  // 屋頂、矮台等可站立頂面：讓角色能落在上面並在走出邊緣時下墜
  player.groundHeightFn = (x, z, maxTop) => collisionWorld.groundHeight(x, z, maxTop);

  // 8. 三模式鏡頭：預設第三人稱，可切換上帝視角 / 第一人稱
  let viewMode = 'thirdperson'; // 'godeye' | 'thirdperson' | 'firstperson'

  const godEyeCam = new GodEyeCamera(camera, renderer.domElement, {
    enabled: false,
  });
  const occlusionFader = new CameraOcclusionFader(camera, occludableMeshes);

  const thirdPersonCam = new ThirdPersonCamera(camera, renderer.domElement, {
    enabled: true,
    initialYaw: 0,
    initialPitch: 0.38,
    initialDistance: 11.5,
  });
  thirdPersonCam.update(player.position, 1);

  const firstPersonCam = new FirstPersonCamera(camera, renderer.domElement, {
    enabled: false,
    initialYaw: 0,
    eyeHeight: 1.75,
  });


  function flightHelpLine() {
    const a = player.getAppearance?.() ?? player.skin;
    if (a === 'goku') {
      return '<li>空中再按 <kbd>Space</kbd>：召喚觔斗雲；騎乘中 <kbd>Space</kbd>上升、<kbd>E</kbd>下降、<kbd>Q</kbd>跳下</li>';
    }
    if (a === 'ssj') {
      return '<li>空中再按 <kbd>Space</kbd>：舞空術浮空，移動即飛行；<kbd>Space</kbd>上升、<kbd>E</kbd>下降、<kbd>Q</kbd>解除</li>';
    }
    return '';
  }

  function updateHudForMode() {
    modeButtons.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.viewMode === viewMode);
    });

    if (viewMode === 'godeye') {
      resetViewBtn.classList.remove('hidden');
      controlsList.innerHTML = `
        <li>左鍵 / 單指拖曳：旋轉俯瞰模型</li>
        <li>右鍵 / <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>：平移視線</li>
        <li>滾輪 / 雙指縮放：放大細看校舍</li>
        <li><kbd>V</kbd>：依序切換視角模式</li>
      `;
    } else if (viewMode === 'thirdperson') {
      resetViewBtn.classList.add('hidden');
      controlsList.innerHTML = `
        <li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 或方向鍵：移動角色</li>
        <li><kbd>Shift</kbd>：加速奔跑｜<kbd>Space</kbd>：跳躍</li>
        <li>${player.skin === 'mendel' ? '<kbd>Q</kbd>：按一下舉起／放下畫像' : '<kbd>Q</kbd>：長按集氣'}｜<kbd>V</kbd>：切換視角</li>
        ${player.skin === 'mendel' ? '<li><kbd>E</kbd>：放置或收起天文望遠鏡</li>' : ''}
        ${flightHelpLine()}
      `;
    } else {
      resetViewBtn.classList.add('hidden');
      controlsList.innerHTML = `
        <li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 或方向鍵：漫步校園</li>
        <li><kbd>Shift</kbd>：加速奔跑｜<kbd>Space</kbd>：跳躍</li>
        <li>滑鼠拖曳 / 單指滑動：環顧四周</li>
        <li><kbd>V</kbd>：切換視角模式</li>
        ${player.skin === 'mendel' ? '<li><kbd>E</kbd>：放置或收起天文望遠鏡</li>' : ''}
        ${flightHelpLine()}
      `;
    }
  }

  function setViewMode(nextMode) {
    if (wallCutscene.active) wallCutscene.endCutscene();
    const prevMode = viewMode;
    viewMode = nextMode;

    godEyeCam.setEnabled(viewMode === 'godeye');
    thirdPersonCam.setEnabled(viewMode === 'thirdperson');

    if (viewMode === 'firstperson') {
      const syncYaw = prevMode === 'thirdperson' ? thirdPersonCam.getYaw() : firstPersonCam.getYaw();
      firstPersonCam.setEnabled(true, syncYaw);
      player.group.visible = false;
      firstPersonCam.update(player.position, 1);
    } else {
      firstPersonCam.setEnabled(false);
      player.group.visible = true;
      if (viewMode === 'thirdperson') {
        if (prevMode === 'firstperson') {
          thirdPersonCam.yaw = firstPersonCam.getYaw();
          thirdPersonCam.targetYaw = firstPersonCam.getYaw();
        }
        thirdPersonCam.update(player.position, 1);
      }
    }

    updateHudForMode();
  }

  modeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      setViewMode(btn.dataset.viewMode);
    });
  });

  resetViewBtn.addEventListener('click', () => {
    if (viewMode === 'godeye') godEyeCam.reset();
  });

  function updateSkinButton() {
    if (!skinToggleBtn) return;
    const labels = {
      student: '🎒 學生',
      goku: '🟠 悟空',
      ssj: '🟡 超級賽亞人',
      mendel: '✝️ 孟德',
    };
    const appearance = player.getAppearance?.() ?? player.skin;
    skinToggleBtn.textContent = labels[appearance] ?? '🟠 悟空';
    skinToggleBtn.title = '切換角色外觀（點擊輪換：學生 → 悟空 → 超級賽亞人 → 孟德；或按 1–4）';
    skinToggleBtn.dataset.skin = appearance;
  }

  function selectSkin(skinName) {
    if (player.setAppearance) player.setAppearance(skinName);
    else player.setSkin(skinName);
    updateSkinButton();
    updateHudForMode();
  }

  function handleToggleSkin() {
    player.toggleSkin();
    updateSkinButton();
    updateHudForMode();
  }

  if (skinToggleBtn) {
    skinToggleBtn.addEventListener('click', handleToggleSkin);
    updateSkinButton();
  }

  const modeOrder = ['godeye', 'thirdperson', 'firstperson'];
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyV' && !e.repeat) {
      const nextIdx = (modeOrder.indexOf(viewMode) + 1) % modeOrder.length;
      setViewMode(modeOrder[nextIdx]);
    } else if (e.code === 'KeyR' && !e.repeat && viewMode === 'godeye') {
      godEyeCam.reset();
    } else if ((e.code === 'Digit1' || e.code === 'Numpad1') && !e.repeat) {
      selectSkin('student');
    } else if ((e.code === 'Digit2' || e.code === 'Numpad2') && !e.repeat) {
      selectSkin('goku');
    } else if ((e.code === 'Digit3' || e.code === 'Numpad3') && !e.repeat) {
      selectSkin('ssj');
    } else if ((e.code === 'Digit4' || e.code === 'Numpad4') && !e.repeat) {
      selectSkin('mendel');
    }
  });

  updateHudForMode();

  // 8. 視窗縮放適應
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    composer.setSize(window.innerWidth, window.innerHeight);
    tiltShiftPass.uniforms.uResolution.value.set(window.innerWidth, window.innerHeight);
  });

  // 10. 主遊戲迴圈
  const clock = new THREE.Clock();
  let lastCoordText = '';
  function setCoordText(text) {
    if (text !== lastCoordText) {
      lastCoordText = text;
      coordReadout.textContent = text;
    }
  }

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    updateCampus(dt);
    const activeCamYaw =
      viewMode === 'firstperson' ? firstPersonCam.getYaw() : thirdPersonCam.getYaw();
    const activeCamPitch =
      viewMode === 'firstperson' ? firstPersonCam.pitch : thirdPersonCam.pitch;
    basketballGame.update(dt, viewMode, activeCamYaw, activeCamPitch);
    telescope.update(dt, viewMode);

    const inCutscene = wallCutscene.update(dt, viewMode, explorationUI.modalOpen);
    if (inCutscene && nimbus.active) nimbus.dismount();

    if (inCutscene) {
      setCoordText('彩蛋觸發：被教官抓包啦！');
      explorationUI.update(dt, viewMode, 0);
    } else if (viewMode === 'godeye') {
      godEyeCam.update(dt);
      setCoordText(`模式：上帝視角｜碰撞體數量：${collisionWorld.getColliderCount()}`);
      explorationUI.update(dt, viewMode, 0);
    } else if (viewMode === 'thirdperson') {
      if (!explorationUI.modalOpen && !telescope.viewing) {
        player.update(dt, thirdPersonCam.getYaw(), collide);
      }
      thirdPersonCam.update(player.position, dt);
      setCoordText(`第三人稱｜位置：(${player.position.x.toFixed(1)}, ${player.position.z.toFixed(1)})`);
      explorationUI.update(dt, viewMode, thirdPersonCam.getYaw());
    } else {
      if (!explorationUI.modalOpen && !telescope.viewing) {
        player.update(dt, firstPersonCam.getYaw(), collide);
      }
      firstPersonCam.hangHoop = player.isHangingOnRim ? player.hangHoop : null;
      firstPersonCam.update(player.position, dt);
      basketballGame.updateHangHands(viewMode);
      setCoordText(`第一人稱｜位置：(${player.position.x.toFixed(1)}, ${player.position.z.toFixed(1)})`);
      explorationUI.update(dt, viewMode, firstPersonCam.getYaw());
    }

    nimbus.update(dt, viewMode);

    const isSprintingView =
      !inCutscene &&
      !explorationUI.modalOpen &&
      (viewMode === 'thirdperson' || viewMode === 'firstperson') &&
      player.isSprinting;
    speedLines.update(dt, isSprintingView);
    occlusionFader.update(viewMode, player.position, inCutscene);
    const appearance = player.getAppearance?.() ?? player.skin;
    if (skinToggleBtn && skinToggleBtn.dataset.skin !== appearance) {
      updateSkinButton();
      updateHudForMode();
    }

    // 上帝視角啟用完整移軸景深，第三人稱保留輕微景深，第一人稱與彩蛋特寫保持全清晰
    const targetBlur = inCutscene || viewMode === 'firstperson' ? 0.0 : viewMode === 'godeye' ? 1.0 : 0.22;
    tiltShiftPass.uniforms.uBlurAmount.value += (targetBlur - tiltShiftPass.uniforms.uBlurAmount.value) * Math.min(1, dt * 8);

    composer.render();
  }

  animate();
}

init().catch((err) => {
  console.error(err);
  const el = document.getElementById('load-error');
  if (el) {
    const title = el.querySelector('h2');
    const desc = el.querySelector('p');
    if (title) title.textContent = '無法載入 3D 場景';
    if (desc) desc.textContent = `錯誤訊息：${err?.message || err}`;
    el.classList.remove('hidden');
  }
});
