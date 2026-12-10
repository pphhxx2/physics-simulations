import * as THREE from 'three';

// ===== 集氣光效共用：柔邊圓形貼圖（Canvas 徑向漸層）與 GLSL 噪聲 =====
let _softSpriteTex = null;
let _softRingTex = null;

/**
 * 平滑彎曲尖刺（二次貝茲曲線管＋逐漸收尖）。用於悟空／超賽頭髮。
 * p0 基部、p2 尖端、bend 為曲線中點相對弦中點的偏移（讓刺彎成弧形）。
 * 頂點顏色由基部 colorA 漸層到尖端 colorB，呈現髮束高光。
 */
function makeCurvedSpikeGeometry(p0, p2, bend, r0, colorA, colorB, thick = 0.72, radial = 8, rings = 7) {
  const P0 = new THREE.Vector3(...p0);
  const P2 = new THREE.Vector3(...p2);
  const P1 = P0.clone().add(P2).multiplyScalar(0.5).add(new THREE.Vector3(...bend));
  const cA = new THREE.Color(colorA);
  const cB = new THREE.Color(colorB);
  const pos = [];
  const col = [];
  const idx = [];
  const tmp = new THREE.Color();
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const a = 1 - t;
    const c = new THREE.Vector3()
      .addScaledVector(P0, a * a)
      .addScaledVector(P1, 2 * a * t)
      .addScaledVector(P2, t * t);
    const T = new THREE.Vector3()
      .addScaledVector(P1.clone().sub(P0), 2 * a)
      .addScaledVector(P2.clone().sub(P1), 2 * t)
      .normalize();
    const ref = Math.abs(T.z) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1);
    const n1 = new THREE.Vector3().crossVectors(T, ref).normalize();
    const n2 = new THREE.Vector3().crossVectors(T, n1).normalize();
    const r = i === rings ? 0 : r0 * Math.pow(1 - t, 0.78);
    tmp.copy(cA).lerp(cB, Math.pow(t, 0.8));
    for (let k = 0; k < radial; k++) {
      const ang = (k / radial) * Math.PI * 2;
      const v = c.clone().addScaledVector(n1, Math.cos(ang) * r).addScaledVector(n2, Math.sin(ang) * r * thick);
      pos.push(v.x, v.y, v.z);
      col.push(tmp.r, tmp.g, tmp.b);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let k = 0; k < radial; k++) {
      const a = i * radial + k;
      const b = i * radial + ((k + 1) % radial);
      const c2 = (i + 1) * radial + k;
      const d = (i + 1) * radial + ((k + 1) % radial);
      idx.push(a, c2, b, b, c2, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function getSoftSpriteTexture() {
  if (_softSpriteTex) return _softSpriteTex;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.22)');
  g.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  _softSpriteTex = new THREE.CanvasTexture(canvas);
  _softSpriteTex.colorSpace = THREE.SRGBColorSpace;
  return _softSpriteTex;
}

// 柔邊光環貼圖（環峰值在半徑 0.73 處，對應原本 RingGeometry(0.55, 0.92)）
function getSoftRingTexture() {
  if (_softRingTex) return _softRingTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const c = size / 2;
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0.0, 'rgba(255,255,255,0)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.12)');
  g.addColorStop(0.73, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.9, 'rgba(255,255,255,0.18)');
  g.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  _softRingTex = new THREE.CanvasTexture(canvas);
  _softRingTex.colorSpace = THREE.SRGBColorSpace;
  return _softRingTex;
}

const KI_NOISE_GLSL = /* glsl */ `
  float kiHash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float kiNoise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(kiHash(i + vec3(0.0, 0.0, 0.0)), kiHash(i + vec3(1.0, 0.0, 0.0)), f.x),
          mix(kiHash(i + vec3(0.0, 1.0, 0.0)), kiHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
      mix(mix(kiHash(i + vec3(0.0, 0.0, 1.0)), kiHash(i + vec3(1.0, 0.0, 1.0)), f.x),
          mix(kiHash(i + vec3(0.0, 1.0, 1.0)), kiHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
      f.z);
  }
`;

/**
 * Low-poly 微縮學生角色與移動控制器：
 * - 支援 WASD / 方向鍵 + Shift 加速
 * - 預留虛擬搖桿輸入介面（步驟三接入）
 * - 移動方向自動對齊目前第三人稱鏡頭水平朝向
 */
export class Player {
  constructor(options = {}) {
    this.bounds = options.bounds ?? { minX: -43, maxX: 43, minZ: -53, maxZ: 53 };
    this.walkSpeed = options.walkSpeed ?? 9.5;
    this.runSpeed = options.runSpeed ?? 16;
    this.radius = options.radius ?? 0.55;

    this.position = new THREE.Vector3(
      options.startX ?? 0,
      0,
      options.startZ ?? 38
    );

    this.keys = new Set();
    this.virtualInput = { x: 0, y: 0 };
    this.walkCycle = 0;
    this.facingAngle = Math.PI; // 初始朝向 -Z（面對校門內的川廊大廳）

    this.velocityY = 0;
    this.gravity = -36;
    this.jumpSpeed = 10.8; // 一般造型跳高約 1.53，舉手可過灌籃門檻
    this.ssjJumpSpeed = 9.5 * Math.SQRT2; // 維持調高前超賽絕對跳高（約 2.51），不跟著再加高
    this.isGrounded = true;
    this.isSprinting = false;
    this.isChargingShot = false;
    this.shootPoseTimer = 0;
    this.isJumpHoldingBall = false;
    this.isHangingOnRim = false;
    this.isOnNimbus = false; // 騎乘觔斗雲（召喚到達與騎乘中）
    this.nimbusRide = null;
    this._nimbusFall = false; // 從雲上跳下、尚未落地
    this.rimHangTime = 0;
    this.hangHoop = null;
    this.hangPos = null;
    this.skin = options.skin ?? 'goku'; // 'goku' | 'student'
    this.kiCharge = 0;
    this.isChargingKi = false;
    this.isSuperSaiyan = false;
    this._kiJustTransformed = false;
    this.auraTime = 0;
    this.auraBurstTimer = 0;
    this.shockwaveTimer = 0;
    this.shockwaveDuration = 0.95;
    this.isHoldingPortrait = false;
    this._portraitRaised = false; // 孟德：按一下 Q 切換舉起／放下畫像
    this.groundHeightFn = null; // (x, z, maxTop) => 可站立地面高度
    this.stepHeight = 0.35; // 自動踏上／踏下的小階高
    this._requireSpaceRelease = false; // 跳下觔斗雲／解除舞空術後，Space 需放開才能再跳
    this._auraFlickerT = 0; // 舞空術結束時氣場閃爍倒數

    this.group = this._createCharacterMesh();
    this.setSkin(this.skin);
    this.group.position.copy(this.position);
    this.group.rotation.y = this.facingAngle;

    this._bindKeyboard();
  }

  setSkin(skinName) {
    const next = this.skins?.[skinName] ? skinName : 'goku';
    const prevParts = this.skins[this.skin];
    const nextParts = this.skins[next];
    if (!nextParts) return this.skin;

    if (prevParts && prevParts !== nextParts) {
      for (const key of ['leftLeg', 'rightLeg', 'leftArm', 'rightArm']) {
        nextParts[key].rotation.copy(prevParts[key].rotation);
      }
    }

    if (next !== 'goku') {
      this.isChargingKi = false;
      this.kiCharge = 0;
      this.setSuperSaiyan(false);
    }
    if (next !== 'mendel') {
      this.isHoldingPortrait = false;
      this._portraitRaised = false;
      if (this.mendelPortrait) this.mendelPortrait.visible = false;
    }

    for (const [key, parts] of Object.entries(this.skins)) {
      parts.group.visible = key === next;
    }
    this.skin = next;
    this.leftLeg = nextParts.leftLeg;
    this.rightLeg = nextParts.rightLeg;
    this.leftArm = nextParts.leftArm;
    this.rightArm = nextParts.rightArm;
    return this.skin;
  }

  setSuperSaiyan(enabled) {
    this.isSuperSaiyan = Boolean(enabled);
    if (!this._gokuFaceMat) return;

    if (this._gokuHairBaseGroup) this._gokuHairBaseGroup.visible = !this.isSuperSaiyan;
    if (this._gokuHairSSJGroup) this._gokuHairSSJGroup.visible = this.isSuperSaiyan;

    if (this.isSuperSaiyan) {
      this._gokuFaceMat.map = this._gokuFaceTexSSJ;
    } else {
      this._gokuFaceMat.map = this._gokuFaceTexBase;
    }
    this._gokuFaceMat.needsUpdate = true;
  }

  /** 目前外觀：'student' | 'goku' | 'ssj' | 'mendel'（超級賽亞人是悟空外觀＋變身狀態） */
  getAppearance() {
    if (this.skin === 'student') return 'student';
    if (this.skin === 'mendel') return 'mendel';
    if (this.skin === 'goku' && this.isSuperSaiyan) return 'ssj';
    return 'goku';
  }

  /**
   * 直接切到指定外觀，不走 Q 集氣動畫。
   * Q 集氣變身流程仍可用：悟空按 Q → 超賽，超賽再按 Q → 孟德。
   */
  setAppearance(name) {
    if (name === 'student') {
      this.setSkin('student');
    } else if (name === 'mendel') {
      this.setSkin('mendel');
    } else if (name === 'ssj') {
      this.setSkin('goku');
      this.setSuperSaiyan(true);
      this.isChargingKi = false;
      this.kiCharge = 0;
    } else {
      this.setSkin('goku');
      this.setSuperSaiyan(false);
      this.isChargingKi = false;
      this.kiCharge = 0;
    }
    return this.getAppearance();
  }

  toggleSkin() {
    const order = ['student', 'goku', 'ssj', 'mendel'];
    const cur = this.getAppearance();
    const idx = Math.max(0, order.indexOf(cur));
    return this.setAppearance(order[(idx + 1) % order.length]);
  }

  _createGokuEmblemTexture(size = 256) {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    ctx.clearRect(0, 0, size, size);
    const cx = size / 2;
    const cy = size / 2;
    const r = size * 0.45;

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#f8f5ee';
    ctx.fill();
    ctx.lineWidth = size * 0.04;
    ctx.strokeStyle = '#1b1d22';
    ctx.stroke();

    ctx.fillStyle = '#14161a';
    ctx.font = `900 ${Math.round(size * 0.56)}px "Microsoft JhengHei", "PingFang TC", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('龜', cx, cy + size * 0.04);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _createGokuFaceTexture(isSSJ = false) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    // 柔和臉頰陰影
    ctx.fillStyle = 'rgba(210, 130, 90, 0.18)';
    ctx.beginPath();
    ctx.ellipse(66, 156, 22, 11, 0, 0, Math.PI * 2);
    ctx.ellipse(190, 156, 22, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    const browColor = isSSJ ? '#e0a712' : '#101216';
    // 眉毛：逐漸收尖的多邊形。原作悟空眉毛由內向外斜上；超賽眉毛壓低、內端下壓並皺向中央
    const drawBrow = (outerX, outerY, innerX, innerY, thick) => {
      ctx.fillStyle = browColor;
      ctx.beginPath();
      ctx.moveTo(outerX, outerY - thick * 0.15);
      ctx.quadraticCurveTo(
        (outerX + innerX) / 2,
        Math.min(outerY, innerY) - thick * 0.7,
        innerX,
        innerY - thick * 0.5
      );
      ctx.lineTo(innerX, innerY + thick * 0.5);
      ctx.quadraticCurveTo((outerX + innerX) / 2, Math.min(outerY, innerY) + thick * 0.2, outerX, outerY + thick * 0.15);
      ctx.closePath();
      ctx.fill();
    };
    if (isSSJ) {
      drawBrow(46, 106, 116, 130, 15);
      drawBrow(210, 106, 140, 130, 15);
    } else {
      drawBrow(46, 92, 112, 112, 13);
      drawBrow(210, 92, 144, 112, 13);
    }

    // 眼睛：細長、銳利。上眼瞼粗黑線，眼白窄，瞳孔小而深
    const drawEye = (cx, dir) => {
      // dir: -1 左眼（外側在左）、+1 右眼（外側在右）
      const outX = cx + dir * 28;
      const inX = cx - dir * 24;
      const lidOutY = isSSJ ? 136 : 126;
      const lidInY = isSSJ ? 142 : 134;
      const lowY = isSSJ ? 154 : 152;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(inX, lidInY);
      ctx.quadraticCurveTo(cx, (isSSJ ? 128 : 118), outX, lidOutY);
      ctx.quadraticCurveTo(cx + dir * 4, lowY, inX, lidInY);
      ctx.closePath();
      ctx.fill();

      // 虹膜／瞳孔
      ctx.save();
      ctx.clip();
      const ix = cx - dir * 2;
      const iy = isSSJ ? 142 : 138;
      ctx.fillStyle = isSSJ ? '#18b9a0' : '#15161b';
      ctx.beginPath();
      ctx.ellipse(ix, iy, 9.5, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isSSJ ? '#0a3a3c' : '#050507';
      ctx.beginPath();
      ctx.arc(ix, iy + 1, isSSJ ? 3.6 : 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.beginPath();
      ctx.arc(ix - 3, iy - 4, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 上眼瞼粗線（外端上挑）
      ctx.strokeStyle = '#0d0e12';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(inX - dir * 2, lidInY + 1);
      ctx.quadraticCurveTo(cx, isSSJ ? 125 : 115, outX + dir * 3, lidOutY - 3);
      ctx.stroke();
      // 下眼瞼細線
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(80, 40, 30, 0.55)';
      ctx.beginPath();
      ctx.moveTo(inX + dir * 4, lidInY + 6);
      ctx.quadraticCurveTo(cx + dir * 4, lowY + 3, outX - dir * 4, lidOutY + 4);
      ctx.stroke();
    };
    drawEye(82, -1);
    drawEye(174, 1);

    // 鼻：僅一道淡影與小鼻孔
    ctx.strokeStyle = 'rgba(150, 90, 60, 0.7)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(127, 150);
    ctx.quadraticCurveTo(123, 166, 130, 169);
    ctx.stroke();

    // 嘴：悟空自信微笑，超賽緊抿（略下彎）
    ctx.strokeStyle = '#6c3e2b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    if (isSSJ) {
      ctx.moveTo(108, 196);
      ctx.quadraticCurveTo(130, 190, 152, 197);
    } else {
      ctx.moveTo(104, 192);
      ctx.quadraticCurveTo(130, 206, 154, 188);
    }
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  _createCharacterMesh() {
    const root = new THREE.Group();

    // 腳底微縮模型接觸陰影圓盤
    this.shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.54, 20),
      new THREE.MeshBasicMaterial({
        color: 0x2d1f14,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      })
    );
    this.shadowDisc.rotation.x = -Math.PI / 2;
    this.shadowDisc.position.y = 0.02;
    root.add(this.shadowDisc);

    this.bodyPivot = new THREE.Group();
    root.add(this.bodyPivot);

    this.skins = {
      goku: this._buildGokuSkin(),
      student: this._buildStudentSkin(),
      mendel: this._buildMendelSkin(),
    };
    this.bodyPivot.add(this.skins.goku.group);
    this.bodyPivot.add(this.skins.student.group);
    this.bodyPivot.add(this.skins.mendel.group);

    this._buildMendelShockwave(root);

    return root;
  }

  _buildMendelShockwave(root) {
    const swGroup = new THREE.Group();
    swGroup.visible = false;
    root.add(swGroup);
    this.mendelShockwaveGroup = swGroup;

    this.mendelRipples = [];
    const ringColors = [0x9ee8ff, 0x38a6ff, 0x1670ff];
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: getSoftRingTexture(),
        color: ringColors[i],
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.08 + i * 0.14;
      ring.renderOrder = 4;
      swGroup.add(ring);
      this.mendelRipples.push({ mesh: ring, mat, delay: i * 0.13 });
    }

    // 衝擊波球罩：柔和 Fresnel 邊緣光（取代整面實心半透明球）
    this.mendelShockDomeMat = new THREE.ShaderMaterial({
      uniforms: {
        uOpacity: { value: 0.45 },
        uColor: { value: new THREE.Color(0x4dc3ff) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        uniform vec3 uColor;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float ndotv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
          float rim = pow(1.0 - ndotv, 2.0);
          vec3 col = mix(uColor, vec3(1.0), rim * 0.5);
          gl_FragColor = vec4(col, (0.12 + 0.88 * rim) * uOpacity * 1.6);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mendelShockDome = new THREE.Mesh(new THREE.SphereGeometry(1.0, 24, 18), this.mendelShockDomeMat);
    this.mendelShockDome.position.y = 1.05;
    this.mendelShockDome.renderOrder = 4;
    swGroup.add(this.mendelShockDome);

    this.mendelFlashLight = new THREE.PointLight(0x3399ff, 0, 16);
    this.mendelFlashLight.position.set(0, 1.4, 0);
    swGroup.add(this.mendelFlashLight);
  }

  triggerMendelShockwave() {
    this.shockwaveTimer = this.shockwaveDuration;
  }

  _buildStudentSkin() {
    const group = new THREE.Group();

    const matSkin = new THREE.MeshStandardMaterial({ color: 0xf4c7a1, roughness: 0.78 });
    const matHair = new THREE.MeshStandardMaterial({ color: 0x2d2420, roughness: 0.85 });
    const matUniform = new THREE.MeshStandardMaterial({ color: 0x2f4368, roughness: 0.72 });
    const matCollar = new THREE.MeshStandardMaterial({ color: 0xf8f4ec, roughness: 0.75 });
    const matPants = new THREE.MeshStandardMaterial({ color: 0x3b3e47, roughness: 0.8 });
    const matShoes = new THREE.MeshStandardMaterial({ color: 0xf0ece3, roughness: 0.7 });
    const matBag = new THREE.MeshStandardMaterial({ color: 0xa64935, roughness: 0.75 });
    const matEye = new THREE.MeshStandardMaterial({ color: 0x1e1916, roughness: 0.4 });

    const leftLeg = this._makeStudentLimb(0.24, 0.62, 0.24, matPants, matShoes);
    leftLeg.position.set(-0.17, 0.66, 0);
    group.add(leftLeg);

    const rightLeg = this._makeStudentLimb(0.24, 0.62, 0.24, matPants, matShoes);
    rightLeg.position.set(0.17, 0.66, 0);
    group.add(rightLeg);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.76, 0.38), matUniform);
    torso.position.y = 1.04;
    torso.castShadow = true;
    torso.receiveShadow = true;
    group.add(torso);

    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.4), matCollar);
    collar.position.set(0, 1.38, 0.01);
    group.add(collar);

    const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.56, 0.22), matBag);
    backpack.position.set(0, 1.04, -0.28);
    backpack.castShadow = true;
    group.add(backpack);

    const leftArm = this._makeStudentArm(matUniform, matSkin);
    leftArm.position.set(-0.46, 1.34, 0);
    group.add(leftArm);

    const rightArm = this._makeStudentArm(matUniform, matSkin);
    rightArm.position.set(0.46, 1.34, 0);
    group.add(rightArm);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.72, 0);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.54, 0.54), matSkin);
    head.castShadow = true;
    head.receiveShadow = true;
    headGroup.add(head);

    const hairTop = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.2, 0.58), matHair);
    hairTop.position.set(0, 0.22, -0.02);
    hairTop.castShadow = true;
    headGroup.add(hairTop);

    const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.36, 0.16), matHair);
    hairBack.position.set(0, 0.04, -0.24);
    hairBack.castShadow = true;
    headGroup.add(hairBack);

    const eyeGeo = new THREE.BoxGeometry(0.07, 0.09, 0.04);
    const leftEye = new THREE.Mesh(eyeGeo, matEye);
    leftEye.position.set(-0.13, 0.02, 0.27);
    headGroup.add(leftEye);

    const rightEye = new THREE.Mesh(eyeGeo, matEye);
    rightEye.position.set(0.13, 0.02, 0.27);
    headGroup.add(rightEye);

    group.add(headGroup);
    return { group, leftLeg, rightLeg, leftArm, rightArm };
  }

  _createMendelFaceTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);

    // 柔和臉頰與鼻翼立體陰影
    ctx.fillStyle = 'rgba(170, 115, 85, 0.16)';
    ctx.beginPath();
    ctx.ellipse(68, 154, 22, 12, 0, 0, Math.PI * 2);
    ctx.ellipse(188, 154, 22, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // 溫和微彎眉毛
    ctx.strokeStyle = '#1b1a18';
    ctx.lineWidth = 7.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(56, 108);
    ctx.quadraticCurveTo(82, 100, 106, 108);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(150, 108);
    ctx.quadraticCurveTo(174, 100, 200, 108);
    ctx.stroke();

    // 沉穩雙眼
    for (const cx of [82, 174]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(cx, 130, 20, 11, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#22201e';
      ctx.lineWidth = 3.5;
      ctx.stroke();

      ctx.fillStyle = '#161514';
      ctx.beginPath();
      ctx.arc(cx, 130, 8.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx - 3, 127, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 鼻影與人中
    ctx.strokeStyle = '#a87454';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(128, 132);
    ctx.lineTo(124, 164);
    ctx.lineTo(132, 166);
    ctx.stroke();

    // 平靜沉穩的嘴唇
    ctx.strokeStyle = '#7c4c3b';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(104, 192);
    ctx.quadraticCurveTo(128, 196, 152, 192);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _buildMendelSkin() {
    const group = new THREE.Group();

    const matSkin = new THREE.MeshStandardMaterial({ color: 0xd6b192, roughness: 0.78 });
    const matHair = new THREE.MeshStandardMaterial({ color: 0x1a1a1d, roughness: 0.78 });
    const matHairFade = new THREE.MeshStandardMaterial({ color: 0x2d2d32, roughness: 0.85 });
    const matRobe = new THREE.MeshStandardMaterial({ color: 0x1d1e22, roughness: 0.84 });
    const matCollar = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.65 });
    const matButton = new THREE.MeshStandardMaterial({ color: 0x0e0e10, roughness: 0.35, metalness: 0.2 });
    const matSilver = new THREE.MeshStandardMaterial({ color: 0xd8dce2, roughness: 0.28, metalness: 0.82 });
    const matGlasses = new THREE.MeshStandardMaterial({ color: 0x8d959e, roughness: 0.25, metalness: 0.85 });
    const matShoes = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.45 });

    // 雙腿（深色長褲與黑皮鞋，從黑袍下擺邁出）
    const leftLeg = this._makeStudentLimb(0.22, 0.62, 0.22, matRobe, matShoes);
    leftLeg.position.set(-0.16, 0.66, 0);
    group.add(leftLeg);

    const rightLeg = this._makeStudentLimb(0.22, 0.62, 0.22, matRobe, matShoes);
    rightLeg.position.set(0.16, 0.66, 0);
    group.add(rightLeg);

    // 黑色神父立領長袍（上身 + 微擴長袍下擺）
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.33, 0.76, 14), matRobe);
    torso.scale.set(1.12, 1, 0.74);
    torso.position.y = 1.04;
    torso.castShadow = true;
    torso.receiveShadow = true;
    group.add(torso);

    const robeSkirt = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.41, 0.56, 14), matRobe);
    robeSkirt.scale.set(1.12, 1, 0.78);
    robeSkirt.position.y = 0.44;
    robeSkirt.castShadow = true;
    robeSkirt.receiveShadow = true;
    group.add(robeSkirt);

    // 白色神父硬領 + 黑領外緣
    const whiteCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.15, 0.1, 14), matCollar);
    whiteCollar.position.set(0, 1.44, 0);
    group.add(whiteCollar);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.115, 0.12, 12), matSkin);
    neck.position.set(0, 1.5, 0);
    group.add(neck);

    // 正面一排黑色排扣（5 顆鈕扣）
    const btnGeo = new THREE.SphereGeometry(0.025, 8, 8);
    for (let i = 0; i < 5; i++) {
      const btn = new THREE.Mesh(btnGeo, matButton);
      btn.position.set(0, 1.32 - i * 0.14, 0.245);
      group.add(btn);
    }

    // 胸前銀色長鍊與十字架項鍊
    const chainLeft = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.46, 6), matSilver);
    chainLeft.position.set(-0.075, 1.18, 0.242);
    chainLeft.rotation.z = 0.26;
    chainLeft.rotation.x = -0.05;
    group.add(chainLeft);

    const chainRight = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.46, 6), matSilver);
    chainRight.position.set(0.075, 1.18, 0.242);
    chainRight.rotation.z = -0.26;
    chainRight.rotation.x = -0.05;
    group.add(chainRight);

    const crossGroup = new THREE.Group();
    crossGroup.position.set(0, 0.87, 0.262);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.19, 0.02), matSilver);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.036, 0.02), matSilver);
    crossH.position.y = 0.03;
    crossGroup.add(crossV, crossH);
    group.add(crossGroup);

    // 雙臂（黑色長袍袖子 + 手掌）
    const leftArm = this._makeStudentArm(matRobe, matSkin);
    leftArm.position.set(-0.43, 1.34, 0);
    group.add(leftArm);

    const rightArm = this._makeStudentArm(matRobe, matSkin);
    rightArm.position.set(0.43, 1.34, 0);
    group.add(rightArm);

    // 頭部（立體圓潤臉型 + 風格化五官 + 一體式西瓜頭 + 細框橢圓眼鏡）
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.72, 0);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.275, 18, 16), matSkin);
    head.scale.set(0.98, 1.04, 0.94);
    head.castShadow = true;
    head.receiveShadow = true;
    headGroup.add(head);

    const earGeo = new THREE.SphereGeometry(0.068, 10, 10);
    const leftEar = new THREE.Mesh(earGeo, matSkin);
    leftEar.scale.set(0.5, 1.05, 0.65);
    leftEar.position.set(-0.265, -0.02, -0.02);
    headGroup.add(leftEar);

    const rightEar = leftEar.clone();
    rightEar.position.x = 0.265;
    headGroup.add(rightEar);

    // 風格化五官透明貼片
    const faceMat = new THREE.MeshStandardMaterial({
      map: this._createMendelFaceTexture(),
      transparent: true,
      depthWrite: false,
      roughness: 0.76,
    });
    const facePatch = new THREE.Mesh(
      new THREE.SphereGeometry(0.278, 18, 14, Math.PI * 0.22, Math.PI * 0.56, Math.PI * 0.24, Math.PI * 0.54),
      faceMat
    );
    facePatch.scale.set(0.98, 1.04, 0.94);
    headGroup.add(facePatch);

    // 一體式西瓜頭（頭頂 + 後腦連貫包覆無縫隙）
    const hairBackDome = new THREE.Mesh(new THREE.SphereGeometry(0.278, 20, 16), matHair);
    hairBackDome.scale.set(0.98, 0.96, 0.9);
    hairBackDome.position.set(0, 0.065, -0.035);
    hairBackDome.castShadow = true;
    headGroup.add(hairBackDome);

    const frontBangs = new THREE.Mesh(
      new THREE.CylinderGeometry(0.276, 0.282, 0.08, 18, 1, false, -Math.PI * 0.44, Math.PI * 0.88),
      matHair
    );
    frontBangs.scale.set(1.0, 1, 0.92);
    frontBangs.position.set(0, 0.195, 0.005);
    frontBangs.castShadow = true;
    headGroup.add(frontBangs);

    // 細框橢圓金屬眼鏡
    const glassesGroup = new THREE.Group();
    glassesGroup.position.set(0, 0.01, 0.266);

    const rimGeo = new THREE.TorusGeometry(0.068, 0.009, 8, 20);
    const leftRim = new THREE.Mesh(rimGeo, matGlasses);
    leftRim.scale.set(1.22, 0.78, 1);
    leftRim.position.set(-0.1, 0, -0.006);
    glassesGroup.add(leftRim);

    const rightRim = leftRim.clone();
    rightRim.position.x = 0.1;
    glassesGroup.add(rightRim);

    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.012, 0.012), matGlasses);
    bridge.position.set(0, 0.008, 0.004);
    glassesGroup.add(bridge);

    const templeGeo = new THREE.BoxGeometry(0.01, 0.01, 0.22);
    const leftTemple = new THREE.Mesh(templeGeo, matGlasses);
    leftTemple.position.set(-0.21, 0.008, -0.12);
    leftTemple.rotation.y = 0.24;
    glassesGroup.add(leftTemple);

    const rightTemple = leftTemple.clone();
    rightTemple.position.x = 0.21;
    rightTemple.rotation.y = -0.24;
    glassesGroup.add(rightTemple);

    headGroup.add(glassesGroup);

    group.add(headGroup);

    // 孟德高舉的肖像畫（使用 照片/孟德.jpg 貼圖＋金框）
    this.mendelPortrait = this._buildMendelPortrait();
    group.add(this.mendelPortrait);

    return { group, leftLeg, rightLeg, leftArm, rightArm };
  }

  _buildMendelPortrait() {
    const portrait = new THREE.Group();
    portrait.position.set(0, 2.2, 0.44);
    portrait.visible = false;

    const texLoader = new THREE.TextureLoader();
    const photoTex = texLoader.load(encodeURI('照片/孟德.jpg'));
    photoTex.colorSpace = THREE.SRGBColorSpace;

    // 復古金色畫框與深木背板
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xc99c42, roughness: 0.42, metalness: 0.45 });
    const matBoard = new THREE.MeshStandardMaterial({ color: 0xefe7d6, roughness: 0.85 });
    const backMat = new THREE.MeshStandardMaterial({ color: 0x4b3322, roughness: 0.85 });
    const photoMat = new THREE.MeshStandardMaterial({ map: photoTex, roughness: 0.65 });

    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.12, 0.055), frameMat);
    frame.castShadow = true;
    portrait.add(frame);

    const backing = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 1.02), backMat);
    backing.position.z = -0.029;
    backing.rotation.y = Math.PI;
    portrait.add(backing);

    const matBorder = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 1.02), matBoard);
    matBorder.position.z = 0.029;
    portrait.add(matBorder);

    const photoPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.92), photoMat);
    photoPlane.position.z = 0.032;
    portrait.add(photoPlane);

    return portrait;
  }

  _makeStudentLimb(w, h, d, matMain, matTip) {
    const pivot = new THREE.Group();
    const leg = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), matMain);
    leg.position.y = -h / 2;
    leg.castShadow = true;
    pivot.add(leg);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, 0.12, d + 0.09), matTip);
    shoe.position.set(0, -h + 0.04, 0.04);
    shoe.castShadow = true;
    pivot.add(shoe);
    return pivot;
  }

  _makeStudentArm(matSleeve, matHand) {
    const pivot = new THREE.Group();
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.46, 0.2), matSleeve);
    sleeve.position.y = -0.22;
    sleeve.castShadow = true;
    pivot.add(sleeve);

    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.14, 0.17), matHand);
    hand.position.y = -0.5;
    hand.castShadow = true;
    pivot.add(hand);
    return pivot;
  }

  _buildGokuSkin() {
    const group = new THREE.Group();

    const matSkin = new THREE.MeshStandardMaterial({ color: 0xf3c198, roughness: 0.72 });
    const matGiOrange = new THREE.MeshStandardMaterial({ color: 0xfc6718, roughness: 0.68 });
    const matGiBlue = new THREE.MeshStandardMaterial({ color: 0x1a3e8c, roughness: 0.66 });
    const matBootYellow = new THREE.MeshStandardMaterial({ color: 0xf3c23c, roughness: 0.58 });
    const matBootRed = new THREE.MeshStandardMaterial({ color: 0xc92c28, roughness: 0.62 });
    const matPoleRed = new THREE.MeshStandardMaterial({ color: 0xb92622, roughness: 0.42, metalness: 0.15 });
    const matStrap = new THREE.MeshStandardMaterial({ color: 0xebe5d9, roughness: 0.8 });

    // 雙腿（寬鬆橘色武道褲 + 經典藍黃紅武道靴）
    const leftLeg = this._makeGokuLeg(matGiOrange, matGiBlue, matBootYellow, matBootRed);
    leftLeg.position.set(-0.17, 0.66, 0);
    group.add(leftLeg);

    const rightLeg = this._makeGokuLeg(matGiOrange, matGiBlue, matBootYellow, matBootRed);
    rightLeg.position.set(0.17, 0.66, 0);
    group.add(rightLeg);

    // 身體軀幹（橘色道服 + 深藍內衣 V 領 + 藍色腰帶）
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.27, 0.72, 12), matGiOrange);
    torso.scale.set(1.12, 1, 0.72);
    torso.position.y = 1.04;
    torso.castShadow = true;
    torso.receiveShadow = true;
    group.add(torso);

    // 深藍內衣領口與上胸
    const innerShirt = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.26, 10), matGiBlue);
    innerShirt.scale.set(1.05, 1, 0.76);
    innerShirt.position.set(0, 1.32, 0.02);
    innerShirt.castShadow = true;
    group.add(innerShirt);

    // 脖子
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.16, 10), matSkin);
    neck.position.set(0, 1.44, 0);
    neck.castShadow = true;
    group.add(neck);

    // 藍色腰帶（Obi）＋ 背後飄帶結尾
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.3, 0.14, 14), matGiBlue);
    belt.scale.set(1.13, 1, 0.75);
    belt.position.y = 0.74;
    belt.castShadow = true;
    group.add(belt);

    const sashLeft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.32, 0.04), matGiBlue);
    sashLeft.position.set(-0.1, 0.56, -0.22);
    sashLeft.rotation.set(0.18, 0, -0.2);
    sashLeft.castShadow = true;
    group.add(sashLeft);

    const sashRight = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.04), matGiBlue);
    sashRight.position.set(0.06, 0.54, -0.23);
    sashRight.rotation.set(0.22, 0, 0.14);
    sashRight.castShadow = true;
    group.add(sashRight);

    // 「龜」字徽章（左胸小徽章 + 背後大徽章）
    const emblemTex = this._createGokuEmblemTexture();
    const emblemMat = new THREE.MeshStandardMaterial({
      map: emblemTex,
      transparent: true,
      roughness: 0.65,
    });

    const backEmblem = new THREE.Mesh(new THREE.CircleGeometry(0.19, 20), emblemMat);
    backEmblem.position.set(0, 1.1, -0.235);
    backEmblem.rotation.y = Math.PI;
    group.add(backEmblem);

    const chestEmblem = new THREE.Mesh(new THREE.CircleGeometry(0.09, 16), emblemMat);
    chestEmblem.position.set(0.16, 1.16, 0.235);
    group.add(chestEmblem);

    // 背後的如意棒（斜跨於背後，保留背後「龜」字清晰可見）
    const poleGroup = new THREE.Group();
    poleGroup.position.set(0.04, 1.12, -0.28);
    poleGroup.rotation.z = 0.58;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 1.18, 10), matPoleRed);
    pole.castShadow = true;
    poleGroup.add(pole);

    const sheath = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.056, 0.38, 10), matStrap);
    sheath.castShadow = true;
    poleGroup.add(sheath);
    group.add(poleGroup);

    // 雙臂（肌肉手臂 + 深藍護腕 + 握拳）
    const leftArm = this._makeGokuArm(matGiOrange, matGiBlue, matSkin);
    leftArm.position.set(-0.43, 1.34, 0);
    group.add(leftArm);

    const rightArm = this._makeGokuArm(matGiOrange, matGiBlue, matSkin);
    rightArm.position.set(0.43, 1.34, 0);
    group.add(rightArm);

    // 頭部與經典刺蝟頭（朝向 +Z）
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.72, 0);

    const headGeo = new THREE.SphereGeometry(0.28, 18, 16);
    const head = new THREE.Mesh(headGeo, matSkin);
    head.scale.set(0.98, 1.04, 0.94);
    head.castShadow = true;
    head.receiveShadow = true;
    headGroup.add(head);

    // 雙耳
    const earGeo = new THREE.SphereGeometry(0.075, 10, 10);
    const leftEar = new THREE.Mesh(earGeo, matSkin);
    leftEar.scale.set(0.55, 1.1, 0.7);
    leftEar.position.set(-0.27, -0.02, -0.02);
    headGroup.add(leftEar);

    const rightEar = leftEar.clone();
    rightEar.position.x = 0.27;
    headGroup.add(rightEar);

    // 精細五官透明貼片（貼合球面頭部，無邊緣接縫）
    const faceTexBase = this._createGokuFaceTexture(false);
    const faceTexSSJ = this._createGokuFaceTexture(true);
    const faceMat = new THREE.MeshStandardMaterial({
      map: faceTexBase,
      transparent: true,
      depthWrite: false,
      roughness: 0.72,
    });
    const facePatch = new THREE.Mesh(
      new THREE.SphereGeometry(0.283, 18, 14, Math.PI * 0.22, Math.PI * 0.56, Math.PI * 0.24, Math.PI * 0.54),
      faceMat
    );
    facePatch.scale.set(0.98, 1.04, 0.94);
    headGroup.add(facePatch);

    this._gokuFaceMat = faceMat;
    this._gokuFaceTexBase = faceTexBase;
    this._gokuFaceTexSSJ = faceTexSSJ;

    // 1. 常態悟空髮型（橫向風掃彎刺：頂部兩根往畫面左橫掃並上拱；兩側水平伸出；畫面右上平滑圓頂；額前 4 根瀏海）
    const matHairBaseCap = new THREE.MeshStandardMaterial({
      color: 0x14161b,
      roughness: 0.5,
      metalness: 0.08,
      transparent: false,
      depthWrite: true,
    });
    const matHairBaseSpike = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.45,
      metalness: 0.1,
      transparent: false,
      depthWrite: true,
    });
    const baseHairGroup = new THREE.Group();
    this._gokuHairBaseGroup = baseHairGroup;
    headGroup.add(baseHairGroup);

    const baseCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.293, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.6),
      matHairBaseCap
    );
    baseCap.rotation.x = -0.25;
    baseCap.position.set(0, 0.03, -0.03);
    baseCap.castShadow = true;
    baseHairGroup.add(baseCap);

    const gokuCapCenter = new THREE.Vector3(0, 0.03, -0.03);
    const addBaseSpike = (p0, p2, bend, r0, thick = 0.75) => {
      // 根部埋進頭蓋內，外形與尖端方向不變，避免刺懸空、與頭蓋分離
      const from = new THREE.Vector3(p0[0], p0[1], p0[2]).sub(gokuCapCenter);
      const d = from.length();
      if (d > 1e-4) from.multiplyScalar(Math.min(d, 0.15) / d);
      const p0e = gokuCapCenter.clone().add(from);
      const spike = new THREE.Mesh(
        makeCurvedSpikeGeometry([p0e.x, p0e.y, p0e.z], p2, bend, r0, 0x0c0d11, 0x353b4a, thick),
        matHairBaseSpike
      );
      spike.castShadow = true;
      baseHairGroup.add(spike);
    };

    // 頂部兩根長刺：根在頭頂偏角色右側（畫面左／-X），幾乎水平往畫面左 sweep，弧線向上拱起（最高約一個頭半徑）
    addBaseSpike([-0.05, 0.29, -0.02], [-0.71, 0.32, -0.06], [0.02, 0.16, 0.0], 0.14);
    addBaseSpike([-0.10, 0.30, -0.02], [-0.48, 0.52, -0.06], [0.0, 0.10, 0.0], 0.13);

    // 畫面右上（角色左側／+X）：平滑圓頂髮塊，與橫向刺不衝突
    const rightMass = new THREE.Mesh(new THREE.SphereGeometry(0.23, 24, 18), matHairBaseCap);
    rightMass.scale.set(1.18, 0.78, 0.98);
    rightMass.position.set(0.13, 0.13, -0.02);
    rightMass.rotation.set(0.12, 0.15, -0.48);
    rightMass.castShadow = true;
    baseHairGroup.add(rightMass);
    const rightMassBlend = new THREE.Mesh(new THREE.SphereGeometry(0.19, 20, 16), matHairBaseCap);
    rightMassBlend.scale.set(1.12, 0.7, 0.95);
    rightMassBlend.position.set(0.20, 0.08, -0.03);
    rightMassBlend.rotation.set(0.1, 0.1, -0.28);
    rightMassBlend.castShadow = true;
    baseHairGroup.add(rightMassBlend);

    // 畫面左側（角色右側／-X）兩根：水平向左，尖端略往下彎
    addBaseSpike([-0.32, 0.13, 0.00], [-0.67, 0.06, -0.04], [0.0, -0.06, 0.0], 0.12);
    addBaseSpike([-0.29, -0.10, 0.00], [-0.55, -0.12, -0.04], [0.0, -0.05, 0.0], 0.11);
    // 畫面右側（角色左側／+X）三根：水平向右，弧線下垂、尖端略往上挑
    addBaseSpike([0.28, 0.20, 0.00], [0.63, 0.21, -0.04], [0.0, -0.07, 0.0], 0.12);
    addBaseSpike([0.31, 0.08, 0.00], [0.64, 0.10, -0.04], [0.0, -0.06, 0.0], 0.11);
    addBaseSpike([0.32, -0.08, 0.00], [0.58, -0.05, -0.04], [0.0, -0.05, 0.0], 0.10);
    // 後腦勺補量（偏後、不要再往上竄高，維持橫向剪影）
    addBaseSpike([-0.14, 0.10, -0.24], [-0.26, 0.16, -0.48], [-0.02, 0.06, 0], 0.12);
    addBaseSpike([0.14, 0.10, -0.24], [0.26, 0.15, -0.48], [0.02, 0.06, 0], 0.12);
    addBaseSpike([0.0, 0.02, -0.28], [0.0, 0.08, -0.50], [0, 0.06, 0], 0.12);

    // 額前 4 根垂落瀏海（中間那根最長）
    addBaseSpike([-0.17, 0.2, 0.2], [-0.2, -0.01, 0.31], [-0.03, 0.04, 0.05], 0.065, 0.8);
    addBaseSpike([-0.05, 0.22, 0.22], [-0.06, -0.08, 0.33], [-0.02, 0.05, 0.06], 0.07, 0.8);
    addBaseSpike([0.07, 0.22, 0.22], [0.09, -0.04, 0.32], [0.03, 0.05, 0.06], 0.07, 0.8);
    addBaseSpike([0.18, 0.19, 0.2], [0.22, 0.0, 0.3], [0.04, 0.04, 0.05], 0.062, 0.8);

    // 2. 超級賽亞人金髮（向上刺尖端微彎往中線收攏；額前 4 撮瀏海、分縫偏左）
    const matHairSSJCap = new THREE.MeshStandardMaterial({
      color: 0xf6c814,
      emissive: new THREE.Color(0xffa800),
      emissiveIntensity: 0.38,
      roughness: 0.4,
      metalness: 0.12,
      transparent: false,
      depthWrite: true,
    });
    const matHairSSJSpike = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      emissive: new THREE.Color(0xffb41a),
      emissiveIntensity: 0.4,
      roughness: 0.38,
      metalness: 0.12,
      transparent: false,
      depthWrite: true,
    });
    const ssjHairGroup = new THREE.Group();
    ssjHairGroup.visible = false;
    this._gokuHairSSJGroup = ssjHairGroup;
    headGroup.add(ssjHairGroup);

    // 貼合頭骨的頭蓋：略大於頭部、髮際線在前額中段，緣口高低起伏，避免像一圈安全帽
    const makeSSJHairCapGeometry = (radius, wSeg, hSeg, thetaLen) => {
      const geo = new THREE.SphereGeometry(radius, wSeg, hSeg, 0, Math.PI * 2, 0, thetaLen);
      const pos = geo.attributes.position;
      const v = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const r = v.length();
        if (r < 1e-6) continue;
        const theta = Math.acos(THREE.MathUtils.clamp(v.y / r, -1, 1));
        if (theta < thetaLen * 0.78) continue;
        const phi = Math.atan2(v.z, -v.x);
        const frontness = Math.sin(phi);
        const wave = Math.sin(phi * 6) * 0.03 + Math.sin(phi * 11 + 0.8) * 0.016;
        // 前緣略往下、兩側與後腦再往下，形成不規則髮際線，避免一圈硬邊
        const dTheta = 0.03 * Math.max(0, frontness) + 0.11 * Math.max(0, -frontness) + 0.07 * Math.abs(Math.cos(phi)) + wave;
        const tBlend = (theta - thetaLen * 0.78) / (thetaLen * 0.22);
        const newTheta = theta + dTheta * tBlend;
        const xz = Math.hypot(v.x, v.z) || 1;
        const newXZ = r * Math.sin(newTheta);
        pos.setXYZ(i, v.x / xz * newXZ, r * Math.cos(newTheta), v.z / xz * newXZ);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
      return geo;
    };
    const ssjCap = new THREE.Mesh(
      makeSSJHairCapGeometry(0.288, 28, 20, Math.PI * 0.46),
      matHairSSJCap
    );
    // 頭部 scale (0.98, 1.04, 0.94)；頭蓋只留薄薄一圈餘量，貼住頭骨
    ssjCap.scale.set(1.01, 1.05, 0.99);
    ssjCap.rotation.x = -0.12;
    ssjCap.position.set(0, 0.02, -0.01);
    ssjCap.castShadow = true;
    ssjHairGroup.add(ssjCap);

    const ssjCapCenter = new THREE.Vector3(0, 0.02, -0.01);
    const addSSJSpike = (p0, p2, bend, r0, thick = 0.7) => {
      // 根部沿指定方向略埋進頭蓋，不要整排都拉回同一半徑（否則前刺會被拉到頭頂後方）
      const from = new THREE.Vector3(p0[0], p0[1], p0[2]).sub(ssjCapCenter);
      const d = from.length();
      if (d > 1e-4) from.multiplyScalar(Math.max(d - 0.07, 0.14) / d);
      const p0e = ssjCapCenter.clone().add(from);
      const spike = new THREE.Mesh(
        makeCurvedSpikeGeometry([p0e.x, p0e.y, p0e.z], p2, bend, r0, 0xe9a800, 0xfff3a0, thick),
        matHairSSJSpike
      );
      spike.castShadow = true;
      ssjHairGroup.add(spike);
    };

    // 向上主刺：長度縮短約 28%，仍維持中段略外張、尖端往中線收攏
    addSSJSpike([0.0, 0.26, 0.0], [0.0, 0.807, -0.036], [0.0, 0.0, 0.014], 0.115);
    addSSJSpike([-0.1, 0.25, 0.0], [-0.071, 0.761, -0.036], [-0.115, 0.0, 0.0], 0.11);
    addSSJSpike([0.1, 0.25, 0.0], [0.071, 0.747, -0.036], [0.115, 0.0, 0.0], 0.11);
    addSSJSpike([-0.18, 0.22, 0.0], [-0.137, 0.681, -0.043], [-0.158, 0.0, 0.0], 0.105);
    addSSJSpike([0.18, 0.22, 0.0], [0.137, 0.666, -0.043], [0.158, 0.0, 0.0], 0.105);
    addSSJSpike([-0.24, 0.16, -0.02], [-0.226, 0.534, -0.063], [-0.158, 0.029, 0.0], 0.1);
    addSSJSpike([0.24, 0.16, -0.02], [0.226, 0.52, -0.063], [0.158, 0.029, 0.0], 0.1);
    addSSJSpike([-0.28, 0.06, -0.04], [-0.41, 0.276, -0.083], [-0.072, 0.043, 0.0], 0.09);
    addSSJSpike([0.28, 0.06, -0.04], [0.41, 0.262, -0.083], [0.072, 0.043, 0.0], 0.09);
    // 頭頂後側中排：加密加厚，蓋住前排與後排之間的冠頂空隙，中等長度、朝上後方
    addSSJSpike([0.0, 0.27, -0.06], [0.0, 0.66, -0.18], [0.0, 0.02, -0.04], 0.13);
    addSSJSpike([-0.1, 0.25, -0.06], [-0.08, 0.62, -0.18], [-0.1, 0.0, -0.03], 0.115);
    addSSJSpike([0.1, 0.25, -0.06], [0.08, 0.60, -0.18], [0.1, 0.0, -0.03], 0.115);
    addSSJSpike([-0.18, 0.22, -0.07], [-0.16, 0.54, -0.19], [-0.12, 0.0, -0.02], 0.105);
    addSSJSpike([0.18, 0.22, -0.07], [0.16, 0.52, -0.19], [0.12, 0.0, -0.02], 0.105);
    addSSJSpike([0.0, 0.24, -0.11], [0.0, 0.60, -0.26], [0.0, 0.02, -0.05], 0.12);
    addSSJSpike([-0.12, 0.22, -0.11], [-0.10, 0.54, -0.26], [-0.08, 0.0, -0.04], 0.1);
    addSSJSpike([0.12, 0.22, -0.11], [0.10, 0.52, -0.26], [0.08, 0.0, -0.04], 0.1);
    // 冠頂正後方一排，朝上後方（根部由 addSSJSpike 埋進頭蓋）
    addSSJSpike([0.0, 0.22, -0.16], [0.0, 0.50, -0.32], [0.0, 0.08, -0.04], 0.13);
    addSSJSpike([-0.1, 0.20, -0.15], [-0.12, 0.46, -0.30], [-0.06, 0.06, -0.03], 0.12);
    addSSJSpike([0.1, 0.20, -0.15], [0.12, 0.44, -0.30], [0.06, 0.06, -0.03], 0.12);
    addSSJSpike([-0.16, 0.16, -0.16], [-0.20, 0.36, -0.30], [-0.06, 0.05, -0.03], 0.11);
    addSSJSpike([0.16, 0.16, -0.16], [0.20, 0.34, -0.30], [0.06, 0.05, -0.03], 0.11);
    // 後排同樣縮短，尖端仍往中線收
    addSSJSpike([-0.08, 0.24, -0.14], [-0.051, 0.715, -0.284], [-0.086, 0.0, -0.014], 0.11);
    addSSJSpike([0.08, 0.24, -0.14], [0.051, 0.701, -0.284], [0.086, 0.0, -0.014], 0.11);
    addSSJSpike([0.0, 0.2, -0.2], [0.0, 0.646, -0.358], [0.0, 0.014, -0.014], 0.11);
    addSSJSpike([-0.2, 0.14, -0.2], [-0.258, 0.442, -0.387], [-0.072, 0.014, -0.014], 0.1);
    addSSJSpike([0.2, 0.14, -0.2], [0.258, 0.428, -0.387], [0.072, 0.014, -0.014], 0.1);
    addSSJSpike([0.0, 0.04, -0.27], [0.0, 0.227, -0.493], [0.0, 0.043, 0.0], 0.1);

    // 前方一排：從頭蓋前緣長出，朝上略向前、尖端往中線收，正面／側面都不能再是光滑圓頂或禿額
    addSSJSpike([0.00, 0.16, 0.22], [0.00, 0.62, 0.32], [0.00, 0.05, 0.08], 0.12);
    addSSJSpike([-0.09, 0.15, 0.21], [-0.07, 0.58, 0.30], [-0.11, 0.03, 0.06], 0.11);
    addSSJSpike([0.09, 0.15, 0.21], [0.07, 0.56, 0.30], [0.11, 0.03, 0.06], 0.11);
    addSSJSpike([-0.17, 0.13, 0.19], [-0.15, 0.50, 0.27], [-0.13, 0.03, 0.05], 0.10);
    addSSJSpike([0.17, 0.13, 0.19], [0.15, 0.48, 0.27], [0.13, 0.03, 0.05], 0.10);
    addSSJSpike([-0.23, 0.10, 0.15], [-0.27, 0.40, 0.22], [-0.11, 0.04, 0.04], 0.09);
    addSSJSpike([0.23, 0.10, 0.15], [0.27, 0.38, 0.22], [0.11, 0.04, 0.04], 0.09);

    // 太陽穴側刺：向上、略向外張，蓋住兩側並在正面看得到
    addSSJSpike([-0.26, 0.06, 0.12], [-0.40, 0.32, 0.12], [-0.08, 0.04, 0.03], 0.09);
    addSSJSpike([0.26, 0.06, 0.12], [0.40, 0.30, 0.12], [0.08, 0.04, 0.03], 0.09);

    // 額前 4 撮瀏海：左右各兩撮，向下略外鉤；分縫偏畫面左；蓋住前額但停在眉上，不要擋住眼睛
    addSSJSpike([-0.20, 0.14, 0.20], [-0.26, 0.04, 0.32], [-0.04, 0.00, 0.04], 0.070, 0.85);
    addSSJSpike([-0.11, 0.15, 0.22], [-0.12, 0.03, 0.33], [0.01, 0.00, 0.05], 0.080, 0.85);
    addSSJSpike([-0.01, 0.15, 0.22], [0.06, 0.03, 0.33], [0.03, 0.00, 0.05], 0.080, 0.85);
    addSSJSpike([0.12, 0.14, 0.20], [0.22, 0.04, 0.32], [0.05, 0.00, 0.04], 0.070, 0.85);

    group.add(headGroup);

    // 氣場特效群組（集氣與超級賽亞人金色氣焰）
    this._buildKiAura(group);

    return { group, leftLeg, rightLeg, leftArm, rightArm };
  }

  _buildKiAura(parentGroup) {
    const auraGroup = new THREE.Group();
    auraGroup.visible = false;
    parentGroup.add(auraGroup);
    this.auraGroup = auraGroup;

    const softTex = getSoftSpriteTexture();
    const isTouch =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0);

    // 地面氣浪：柔邊光暈平面（取代硬邊 RingGeometry）
    this.ringMat = new THREE.MeshBasicMaterial({
      map: getSoftRingTexture(),
      color: 0xffd24a,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.auraRing = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.ringMat);
    this.auraRing.rotation.x = -Math.PI / 2;
    this.auraRing.position.y = 0.06;
    this.auraRing.renderOrder = 3;
    auraGroup.add(this.auraRing);

    // 腳下持續發亮的柔光
    this.groundGlowMat = new THREE.MeshBasicMaterial({
      map: softTex,
      color: 0xffe08a,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.groundGlow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), this.groundGlowMat);
    this.groundGlow.rotation.x = -Math.PI / 2;
    this.groundGlow.position.y = 0.07;
    this.groundGlow.renderOrder = 3;
    auraGroup.add(this.groundGlow);

    // 上升螺旋氣流粒子：柔邊圓形點精靈 + Additive，手機自動減量
    const count = isTouch ? 36 : 84;
    this.kiParticleCount = count;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    this.kiParticleGeo = new THREE.BufferGeometry();
    this.kiParticleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.kiParticleGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    this.kiParticleGeo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

    this.kiParticleMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: softTex },
        uColor: { value: new THREE.Color(0xffe27a) },
        uPixelScale: { value: 600 },
      },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute float aAlpha;
        uniform float uPixelScale;
        varying float vAlpha;
        void main() {
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixelScale / max(0.1, -mv.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uColor;
        varying float vAlpha;
        void main() {
          vec4 t = texture2D(uMap, gl_PointCoord);
          // 中心偏白熱、邊緣帶主色，整體柔邊
          vec3 col = mix(uColor, vec3(1.0), pow(t.a, 3.0) * 0.65);
          gl_FragColor = vec4(col, t.a * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.kiParticles = new THREE.Points(this.kiParticleGeo, this.kiParticleMat);
    this.kiParticles.frustumCulled = false;
    this.kiParticles.renderOrder = 4;
    auraGroup.add(this.kiParticles);

    // 每顆粒子的狀態（壽命、螺旋角、半徑、速度、噪聲種子、出現門檻）
    this.kiParticleState = [];
    for (let i = 0; i < count; i++) {
      const st = {
        age: 0,
        life: 1,
        angle: 0,
        radius: 0,
        rise: 1,
        spin: 1,
        seed: Math.random() * 100,
        size: 1,
        threshold: i / count,
      };
      this._respawnKiParticle(st);
      st.age = Math.random() * st.life; // 初始錯開，避免同時冒出
      this.kiParticleState.push(st);
    }

    // 角色周圍流動火焰邊緣氣罩（噪聲位移 + Fresnel 邊緣發光，取代方塊感錐形火焰）
    this.auraDomeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPower: { value: 0 },
        uColorInner: { value: new THREE.Color(0xffffff) },
        uColorOuter: { value: new THREE.Color(0xffb000) },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec3 vLocalPos;
        ${KI_NOISE_GLSL}
        void main() {
          float up = smoothstep(-0.3, 1.1, position.y);
          float n = kiNoise(position * 2.2 + vec3(0.0, -uTime * 2.4, 0.0));
          vec3 p = position + normal * (n - 0.5) * 0.5 * (0.35 + up);
          // 頂部被氣流往上拉長，形成飄動的火焰舌
          p.y += up * up * n * 0.38;
          vLocalPos = p;
          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uPower;
        uniform vec3 uColorInner;
        uniform vec3 uColorOuter;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        varying vec3 vLocalPos;
        ${KI_NOISE_GLSL}
        void main() {
          float ndotv = clamp(abs(dot(normalize(vNormalView), normalize(vViewDir))), 0.0, 1.0);
          float rim = pow(1.0 - ndotv, 1.8);
          // 縱向拉長的噪聲 → 向上流動的氣流條紋；邊緣依噪聲破碎成火焰狀
          vec3 q = vLocalPos * vec3(4.2, 0.9, 4.2) + vec3(0.0, -uTime * 3.4, 0.0);
          float flow = 0.55 * kiNoise(q) + 0.45 * kiNoise(q * 2.1 + vec3(7.0, -uTime * 2.2, 3.0));
          float edgeCut = smoothstep(0.30, 0.68, flow);
          float fadeBottom = smoothstep(-1.25, -0.45, vLocalPos.y);
          float fadeTop = 1.0 - smoothstep(0.75, 1.5, vLocalPos.y);
          float heat = clamp(rim * 1.1 + (1.0 - flow) * 0.5, 0.0, 1.0);
          vec3 col = mix(uColorInner, uColorOuter, heat);
          float alpha = (0.012 + 0.8 * rim) * edgeCut * (0.45 + 0.9 * flow) * fadeBottom * fadeTop * uPower;
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.auraDome = new THREE.Mesh(new THREE.SphereGeometry(1.22, 32, 24), this.auraDomeMat);
    this.auraDome.scale.set(0.95, 1.28, 0.95);
    this.auraDome.position.y = 1.15;
    this.auraDome.renderOrder = 3;
    auraGroup.add(this.auraDome);

    // 角色周圍金色點光源
    // 放在頭頂後上方、距離較遠：避免打在下巴底面與上臂內側造成過曝光斑
    this.kiLight = new THREE.PointLight(0xffcf40, 0, 14, 2);
    this.kiLight.position.set(0, 2.9, -1.4);
    auraGroup.add(this.kiLight);
  }

  _respawnKiParticle(st) {
    st.age = 0;
    st.life = 1.0 + Math.random() * 1.0;
    st.angle = Math.random() * Math.PI * 2;
    st.radius = 0.28 + Math.random() * 0.5;
    st.rise = 1.3 + Math.random() * 1.5;
    st.spin = (Math.random() < 0.5 ? -1 : 1) * (1.6 + Math.random() * 2.0);
    st.seed = Math.random() * 100;
    st.size = 0.22 + Math.random() * 0.3;
  }

  /** 釋放集氣光效使用的幾何、材質與共用貼圖（角色被銷毀時呼叫） */
  disposeKiEffects() {
    const disposables = [
      this.kiParticleGeo,
      this.kiParticleMat,
      this.auraDome?.geometry,
      this.auraDomeMat,
      this.auraRing?.geometry,
      this.ringMat,
      this.groundGlow?.geometry,
      this.groundGlowMat,
      this.mendelShockDome?.geometry,
      this.mendelShockDomeMat,
    ];
    for (const r of this.mendelRipples || []) {
      disposables.push(r.mesh.geometry, r.mat);
    }
    for (const d of disposables) d?.dispose?.();
    if (_softSpriteTex) {
      _softSpriteTex.dispose();
      _softSpriteTex = null;
    }
    if (_softRingTex) {
      _softRingTex.dispose();
      _softRingTex = null;
    }
  }

  _makeGokuLeg(matPants, matBootBlue, matBootYellow, matBootRed) {
    const pivot = new THREE.Group();
    // 寬鬆武道褲大腿
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.16, 0.36, 10), matPants);
    thigh.position.y = -0.18;
    thigh.castShadow = true;
    pivot.add(thigh);

    // 藍色武道長靴筒
    const bootShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.105, 0.26, 10), matBootBlue);
    bootShaft.position.y = -0.47;
    bootShaft.castShadow = true;
    pivot.add(bootShaft);

    // 靴筒黃色滾邊與紅色直紋
    const bootTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.124, 0.124, 0.045, 10), matBootYellow);
    bootTrim.position.y = -0.36;
    pivot.add(bootTrim);

    const bootStripe = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.24, 0.04), matBootRed);
    bootStripe.position.set(0, -0.47, 0.1);
    pivot.add(bootStripe);

    // 靴底腳掌
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.31), matBootBlue);
    shoe.position.set(0, -0.6, 0.04);
    shoe.castShadow = true;
    pivot.add(shoe);

    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.035, 0.32), matBootYellow);
    sole.position.set(0, -0.645, 0.04);
    pivot.add(sole);

    return pivot;
  }

  _makeGokuArm(matSleeve, matWrist, matSkin) {
    const pivot = new THREE.Group();
    // 武道服無袖肩翼
    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 8), matSleeve);
    shoulderCap.scale.set(1.05, 0.75, 1.05);
    shoulderCap.position.y = -0.04;
    shoulderCap.castShadow = true;
    pivot.add(shoulderCap);

    // 結實裸露手臂
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.082, 0.32, 10), matSkin);
    arm.position.y = -0.22;
    arm.castShadow = true;
    pivot.add(arm);

    // 藍色護腕
    const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.092, 0.12, 10), matWrist);
    wrist.position.y = -0.4;
    wrist.castShadow = true;
    pivot.add(wrist);

    // 握拳手掌
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.092, 10, 8), matSkin);
    fist.position.y = -0.51;
    fist.castShadow = true;
    pivot.add(fist);

    return pivot;
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space') {
        e.preventDefault();
      }
      // 孟德：按一下 Q 切換舉起／放下畫像（長按連發不重複切換）
      if (e.code === 'KeyQ' && !e.repeat && this.skin === 'mendel' && !this.isHangingOnRim && !this.isOnNimbus) {
        this._portraitRaised = !this._portraitRaised;
      }
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
    });
  }

  // 碰撞判定用的腳底高度：騎觔斗雲／舞空術時用飛行高度，其餘為角色腳底（可站上屋頂、矮台）
  getCollisionFeetY() {
    if (this.nimbusRide) return this.nimbusRide.getCollisionFeetY();
    return Math.max(0, this.position.y);
  }

  // 腳下可站立的地面高度（屋頂／矮台／地面），由 main 注入碰撞世界查詢
  _groundAt(x, z, maxTop) {
    return this.groundHeightFn ? this.groundHeightFn(x, z, maxTop) : 0;
  }

  // 超級賽亞人舞空術姿勢：f=0 原地浮空（腿微彎、手臂放鬆、輕微上下飄），f=1 全速飛行（前傾約 66°、一臂前伸、一臂後收）
  _applyKiFlightPose(dt, f, speed) {
    const b = 1 - Math.exp(-9 * dt);
    const t = this.auraTime;
    const pitch = 1.15 * f; // 約 66°
    const hoverBob = Math.sin(t * 2.1) * 0.07 * (1 - f);
    const set = (obj, axis, target) => {
      obj.rotation[axis] += (target - obj.rotation[axis]) * b;
    };
    // 腿：浮空時一腳略屈、一腳放鬆；飛行時伸直併攏朝後
    set(this.leftLeg, 'x', (-0.18 + Math.sin(t * 1.7) * 0.04) * (1 - f) + 0.12 * f);
    set(this.rightLeg, 'x', (0.22 + Math.sin(t * 1.7 + 1) * 0.04) * (1 - f) + 0.05 * f);
    set(this.leftLeg, 'z', 0.0);
    set(this.rightLeg, 'z', 0.0);
    // 臂：浮空時自然下垂略外張；飛行時左臂貼身後收、右臂向前伸出拳頭
    set(this.leftArm, 'x', -0.1 * (1 - f) + 0.15 * f);
    set(this.leftArm, 'z', -0.28 * (1 - f) - 0.08 * f);
    set(this.rightArm, 'x', -0.1 * (1 - f) + -2.85 * f);
    set(this.rightArm, 'z', 0.28 * (1 - f) + 0.05 * f);
    // 身體繞腰部前傾：補償位置讓腰（離地約 1.0）保持原處
    const pivotCenter = 1.0;
    this.bodyPivot.rotation.x += (0.03 + pitch - this.bodyPivot.rotation.x) * b;
    this.bodyPivot.rotation.y *= 1 - b;
    const th = this.bodyPivot.rotation.x;
    this.bodyPivot.position.set(0, pivotCenter - Math.cos(th) * pivotCenter + hoverBob, -Math.sin(th) * pivotCenter);
  }

  _updateNimbusRide(dt, cameraYaw, resolveCollision) {
    this._updateKiAura(dt);
    this._updateMendelShockwave(dt);
    this.isHoldingPortrait = false;
    this._portraitRaised = false;
    if (this.mendelPortrait) this.mendelPortrait.visible = false;
    this.isChargingKi = false;
    this.kiCharge = Math.max(0, this.kiCharge - dt * 0.65);
    this.isGrounded = false;
    this.velocityY = 0;

    const info = this.nimbusRide.drivePlayer(dt, cameraYaw, resolveCollision) || { speed: 0 };
    this.isSprinting = false;

    if (this.nimbusRide.mode === 'ki') {
      this._applyKiFlightPose(dt, this.nimbusRide.flightBlend ?? 0, info.speed);
      this.group.position.copy(this.position);
      this.group.rotation.y = this.facingAngle;
      this.shadowDisc.position.y = -this.position.y + 0.02;
      const sc = Math.max(0.3, 1 - this.position.y * 0.05);
      this.shadowDisc.scale.setScalar(sc);
      this.shadowDisc.material.opacity = 0.22 * sc;
      return;
    }

    // 站姿微蹲，雙臂略向外張保持平衡，移動時身體前傾
    const b = 1 - Math.exp(-10 * dt);
    const lean = Math.min(0.28, info.speed * 0.012);
    this.leftLeg.rotation.x += (-0.16 - this.leftLeg.rotation.x) * b;
    this.rightLeg.rotation.x += (0.2 - this.rightLeg.rotation.x) * b;
    this.leftArm.rotation.x += (-0.22 - this.leftArm.rotation.x) * b;
    this.rightArm.rotation.x += (-0.22 - this.rightArm.rotation.x) * b;
    this.leftArm.rotation.z += (-0.45 - this.leftArm.rotation.z) * b;
    this.rightArm.rotation.z += (0.45 - this.rightArm.rotation.z) * b;
    this.bodyPivot.rotation.x += (0.06 + lean - this.bodyPivot.rotation.x) * b;
    this.bodyPivot.rotation.y *= 1 - b;
    this.bodyPivot.position.set(0, -0.06, 0);

    this.shadowDisc.position.y = -this.position.y + 0.02;
    const shadowScale = Math.max(0.3, 1 - this.position.y * 0.05);
    this.shadowDisc.scale.setScalar(shadowScale);
    this.shadowDisc.material.opacity = 0.22 * shadowScale;

    this.group.position.copy(this.position);
    this.group.rotation.y = this.facingAngle;
  }

  getJumpSpeed() {
    return this.isSuperSaiyan ? this.ssjJumpSpeed : this.jumpSpeed;
  }

  jump() {
    if (this.isGrounded && !this.isHangingOnRim) {
      this.velocityY = this.getJumpSpeed();
      this.isGrounded = false;
    }
  }

  startRimHang(hoop) {
    this.isHangingOnRim = true;
    this.hangHoop = hoop;
    this.rimHangTime = 0;
    this.isGrounded = false;
    this.velocityY = 0;
    this.isChargingShot = false;
    this.isJumpHoldingBall = false;
    this.shootPoseTimer = 0;

    // 保留起跳時的朝向角度，僅將水平位置收斂至籃框抓握半徑內
    const dx = this.position.x - hoop.rimWorldX;
    const dz = this.position.z - hoop.rimWorldZ;
    const dist = Math.hypot(dx, dz);
    const maxGrabDist = 0.45;
    let hx = this.position.x;
    let hz = this.position.z;
    if (dist > maxGrabDist && dist > 0.001) {
      hx = hoop.rimWorldX + (dx / dist) * maxGrabDist;
      hz = hoop.rimWorldZ + (dz / dist) * maxGrabDist;
    }
    this.hangPos = { x: hx, y: hoop.rimWorldY - 1.92, z: hz };
    this.position.set(this.hangPos.x, this.hangPos.y, this.hangPos.z);
  }

  releaseRimHang() {
    if (!this.isHangingOnRim) return;
    this.isHangingOnRim = false;
    this.hangHoop = null;
    this.hangPos = null;
    this.isGrounded = false;
    this.velocityY = -1.5;
  }

  setChargingShot(charging) {
    this.isChargingShot = charging;
  }

  setJumpHoldingBall(holding) {
    this.isJumpHoldingBall = holding;
  }

  triggerShootPose() {
    this.isChargingShot = false;
    this.shootPoseTimer = 0.48;
  }

  setVirtualInput(x, y) {
    this.virtualInput.x = x;
    this.virtualInput.y = y;
  }

  _getMoveAxes() {
    let inputX = this.virtualInput.x;
    let inputZ = this.virtualInput.y; // +1 往前（螢幕上方），-1 往後

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) inputZ += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) inputZ -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) inputX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) inputX += 1;

    const len = Math.hypot(inputX, inputZ);
    if (len > 1) {
      inputX /= len;
      inputZ /= len;
    }
    return { inputX, inputZ, magnitude: Math.min(len, 1) };
  }

  update(dt, cameraYaw, resolveCollision = null) {
    if (this.isHangingOnRim) {
      if (!this.keys.has('Space')) {
        this.releaseRimHang();
      } else {
        if (this.hangPos) {
          this.position.set(this.hangPos.x, this.hangPos.y, this.hangPos.z);
        }
        this.velocityY = 0;
        this.rimHangTime += dt;
        const swing = Math.sin(this.rimHangTime * 4.5) * 0.08;
        const hangBlend = 1 - Math.exp(-22 * dt);
        this.leftArm.rotation.x += (-2.75 - this.leftArm.rotation.x) * hangBlend;
        this.rightArm.rotation.x += (-2.75 - this.rightArm.rotation.x) * hangBlend;
        this.leftArm.rotation.z += (0.14 - this.leftArm.rotation.z) * hangBlend;
        this.rightArm.rotation.z += (-0.14 - this.rightArm.rotation.z) * hangBlend;
        this.leftLeg.rotation.x += (0.28 + swing * 1.4 - this.leftLeg.rotation.x) * hangBlend;
        this.rightLeg.rotation.x += (0.18 + swing * 1.4 - this.rightLeg.rotation.x) * hangBlend;
        this.bodyPivot.rotation.x += (swing - this.bodyPivot.rotation.x) * hangBlend;
        this.bodyPivot.rotation.y *= 1 - hangBlend;
        this.bodyPivot.position.y *= 1 - hangBlend;

        this.shadowDisc.position.y = -this.position.y + 0.02;
        const shadowScale = Math.max(0.45, 1 - this.position.y * 0.14);
        this.shadowDisc.scale.setScalar(shadowScale);
        this.shadowDisc.material.opacity = 0.22 * shadowScale;

        this.group.position.copy(this.position);
        this.group.rotation.y = this.facingAngle;
        return;
      }
    }

    if (this.nimbusRide) {
      this._updateNimbusRide(dt, cameraYaw, resolveCollision);
      return;
    }

    // 悟空兩段集氣變身，以及孟德按一下 Q 切換舉起肖像畫
    const holdingQ = this.keys.has('KeyQ') && !this.isHangingOnRim;
    if (!holdingQ) {
      this._kiJustTransformed = false;
    }
    if (this.skin !== 'mendel' || this.isHangingOnRim) {
      this._portraitRaised = false;
    }

    if (this.skin === 'goku' && holdingQ && !this._kiJustTransformed) {
      this.isChargingKi = true;
      this.kiCharge = Math.min(1, this.kiCharge + dt * 0.3); // 約 3.33 秒集滿
      if (this.kiCharge >= 1) {
        this.isChargingKi = false;
        this.kiCharge = 0;
        this._kiJustTransformed = true;
        if (!this.isSuperSaiyan) {
          this.setSuperSaiyan(true);
          this.auraBurstTimer = 0.72; // 原 0.48 的 1.5 倍
        } else {
          this.setSkin('mendel');
          this.triggerMendelShockwave();
        }
      }
    } else {
      this.isChargingKi = false;
      this.kiCharge = Math.max(0, this.kiCharge - dt * 0.65);
    }

    this.isHoldingPortrait = this.skin === 'mendel' && this._portraitRaised;
    if (this.mendelPortrait) {
      this.mendelPortrait.visible = this.isHoldingPortrait;
    }

    this._updateKiAura(dt);
    this._updateMendelShockwave(dt);

    if (!this.keys.has('Space')) this._requireSpaceRelease = false;
    if (this.keys.has('Space') && this.isGrounded && !this.isChargingKi && !this._requireSpaceRelease) {
      this.jump();
    }

    if (!this.isGrounded) {
      const prevY = this.position.y;
      this.velocityY += this.gravity * dt;
      this.position.y += this.velocityY * dt;
      // 下落時若越過腳下可站立頂面（屋頂、矮台、地面）就落在上面；用上一幀高度判斷，避免高速穿透
      if (this.velocityY <= 0) {
        const gh = this._groundAt(this.position.x, this.position.z, prevY + this.stepHeight);
        if (this.position.y <= gh) {
          this.position.y = gh;
          this.velocityY = 0;
          this.isGrounded = true;
          this._nimbusFall = false;
        }
      }
      // 空中也要持續處理與牆面的碰撞，避免卡進建築內
      if (!this.isGrounded && resolveCollision) {
        resolveCollision(this.position, this.radius);
      }
    }

    const { inputX, inputZ, magnitude } = this._getMoveAxes();
    const isRunning = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const ssjMult = this.isSuperSaiyan ? 1.25 : 1.0; // 超級賽亞人移動速度 1.25 倍
    const moveScale = this.isChargingKi ? 0.15 : 1.0;
    this.isSprinting = isRunning && magnitude > 0.01 && !this.isChargingKi;
    const speed = (isRunning ? this.runSpeed : this.walkSpeed) * ssjMult * moveScale * magnitude;

    if (magnitude > 0.01) {
      // 依據鏡頭水平角轉換螢幕前後左右為世界座標方向
      const forwardX = -Math.sin(cameraYaw);
      const forwardZ = -Math.cos(cameraYaw);
      const rightX = Math.cos(cameraYaw);
      const rightZ = -Math.sin(cameraYaw);

      let dirX = forwardX * inputZ + rightX * inputX;
      let dirZ = forwardZ * inputZ + rightZ * inputX;
      const dirLen = Math.hypot(dirX, dirZ) || 1;
      dirX /= dirLen;
      dirZ /= dirLen;

      this.position.x += dirX * speed * dt;
      this.position.z += dirZ * speed * dt;

      if (resolveCollision) {
        resolveCollision(this.position, this.radius);
      }

      this.position.x = THREE.MathUtils.clamp(this.position.x, this.bounds.minX, this.bounds.maxX);
      this.position.z = THREE.MathUtils.clamp(this.position.z, this.bounds.minZ, this.bounds.maxZ);

      // 角色平滑轉向移動方向
      const targetAngle = Math.atan2(dirX, dirZ);
      let angleDiff = targetAngle - this.facingAngle;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      this.facingAngle += angleDiff * (1 - Math.exp(-14 * dt));

      if (this.isGrounded) {
        // 擺臂與跨步動畫（跑步時加入前傾、扭腰、大跨步與彈跳節奏）
        this.walkCycle += dt * (isRunning ? 18.5 : 10);
        const legAmp = isRunning ? 0.96 : 0.5;
        const armAmp = isRunning ? 1.05 : 0.42;
        const swing = Math.sin(this.walkCycle);
        const bounce = Math.abs(Math.cos(this.walkCycle)) * (isRunning ? 0.16 : 0.07);

        this.leftLeg.rotation.x = swing * legAmp;
        this.rightLeg.rotation.x = -swing * legAmp;
        if (!this.isHoldingPortrait) {
          this.leftArm.rotation.x = -swing * armAmp;
          this.rightArm.rotation.x = swing * armAmp;

          const armTuck = isRunning ? 0.14 : 0.02;
          this.leftArm.rotation.z += (armTuck - this.leftArm.rotation.z) * (1 - Math.exp(-12 * dt));
          this.rightArm.rotation.z += (-armTuck - this.rightArm.rotation.z) * (1 - Math.exp(-12 * dt));
        }

        const targetLean = isRunning ? 0.22 : 0.04;
        const targetTwist = isRunning ? swing * 0.09 : 0;
        const bodyBlend = 1 - Math.exp(-12 * dt);
        this.bodyPivot.rotation.x += (targetLean - this.bodyPivot.rotation.x) * bodyBlend;
        this.bodyPivot.rotation.y += (targetTwist - this.bodyPivot.rotation.y) * bodyBlend;
        this.bodyPivot.position.y = bounce;
      }
    } else if (this.isGrounded) {
      const relax = 1 - Math.exp(-12 * dt);
      if (this.isChargingKi) {
        // 集氣扎馬步姿勢（微蹲、雙拳外張蓄力、身體震動）
        const poseBlend = 1 - Math.exp(-16 * dt);
        this.leftLeg.rotation.x += (-0.28 - this.leftLeg.rotation.x) * poseBlend;
        this.rightLeg.rotation.x += (0.24 - this.rightLeg.rotation.x) * poseBlend;
        this.leftArm.rotation.x += (-0.52 - this.leftArm.rotation.x) * poseBlend;
        this.rightArm.rotation.x += (-0.52 - this.rightArm.rotation.x) * poseBlend;
        this.leftArm.rotation.z += (-0.55 - this.leftArm.rotation.z) * poseBlend;
        this.rightArm.rotation.z += (0.55 - this.rightArm.rotation.z) * poseBlend;
        this.bodyPivot.rotation.x += (0.12 - this.bodyPivot.rotation.x) * poseBlend;
        this.bodyPivot.rotation.y *= 1 - poseBlend;
        const shake = Math.sin(this.auraTime * 52) * (0.018 + this.kiCharge * 0.025);
        this.bodyPivot.position.set(shake, -0.08, 0);
      } else {
        this.leftLeg.rotation.x *= 1 - relax;
        this.rightLeg.rotation.x *= 1 - relax;
        if (!this.isHoldingPortrait) {
          this.leftArm.rotation.x *= 1 - relax;
          this.rightArm.rotation.x *= 1 - relax;
          this.leftArm.rotation.z *= 1 - relax;
          this.rightArm.rotation.z *= 1 - relax;
        }
        this.bodyPivot.rotation.x *= 1 - relax;
        this.bodyPivot.rotation.y *= 1 - relax;
        this.bodyPivot.position.set(0, this.bodyPivot.position.y * (1 - relax), 0);
      }
    }

    // 站在地面／屋頂／矮台上時跟隨腳下地面高度：小階自動踏上或踏下，走出邊緣就開始下墜
    if (this.isGrounded && !this.isHangingOnRim) {
      const gh = this._groundAt(this.position.x, this.position.z, this.position.y + this.stepHeight);
      if (gh >= this.position.y - 1e-4 || this.position.y - gh <= this.stepHeight) {
        this.position.y = gh;
      } else {
        this.isGrounded = false;
        this.velocityY = 0;
      }
    }

    if (!this.isGrounded) {
      const jumpBlend = 1 - Math.exp(-16 * dt);
      const jumpArmX = this.keys.has('Space') ? -2.75 : -0.65;
      this.leftLeg.rotation.x += (0.35 - this.leftLeg.rotation.x) * jumpBlend;
      this.rightLeg.rotation.x += (-0.35 - this.rightLeg.rotation.x) * jumpBlend;
      if (!this.isHoldingPortrait) {
        this.leftArm.rotation.x += (jumpArmX - this.leftArm.rotation.x) * jumpBlend;
        this.rightArm.rotation.x += (jumpArmX - this.rightArm.rotation.x) * jumpBlend;
        this.leftArm.rotation.z *= 1 - jumpBlend;
        this.rightArm.rotation.z *= 1 - jumpBlend;
      }
      // 舞空術剛解除時前傾姿勢慢慢回正，不瞬間彈回
      const tiltBlend = this._auraFlickerT > 0 ? 1 - Math.exp(-6 * dt) : jumpBlend;
      this.bodyPivot.rotation.x *= 1 - tiltBlend;
      this.bodyPivot.rotation.y *= 1 - jumpBlend;
      this.bodyPivot.position.y *= 1 - tiltBlend;
      this.bodyPivot.position.z *= 1 - tiltBlend;
    }

    // 投籃集氣、持球跳躍或出手舉高雙手姿勢（覆蓋手臂角度）
    if (this.shootPoseTimer > 0) {
      this.shootPoseTimer = Math.max(0, this.shootPoseTimer - dt);
    }
    if (this.isChargingShot || this.isJumpHoldingBall || this.shootPoseTimer > 0) {
      const armBlend = 1 - Math.exp(-20 * dt);
      // -2.35 rad ≈ 往斜上方 45° 舉高（-1.57 水平向前、-3.14 垂直朝上）
      let targetArmX = -2.55;
      if (this.shootPoseTimer > 0) targetArmX = -2.85;
      else if (this.isJumpHoldingBall) targetArmX = -2.35;
      this.leftArm.rotation.x += (targetArmX - this.leftArm.rotation.x) * armBlend;
      this.rightArm.rotation.x += (targetArmX - this.rightArm.rotation.x) * armBlend;
      this.leftArm.rotation.z += (0.22 - this.leftArm.rotation.z) * armBlend;
      this.rightArm.rotation.z += (-0.22 - this.rightArm.rotation.z) * armBlend;
    } else if (this.isHoldingPortrait) {
      // 孟德雙手往前上方高舉，雙掌剛好托住畫框下緣
      const armBlend = 1 - Math.exp(-22 * dt);
      this.leftArm.rotation.x += (-2.28 - this.leftArm.rotation.x) * armBlend;
      this.rightArm.rotation.x += (-2.28 - this.rightArm.rotation.x) * armBlend;
      this.leftArm.rotation.z += (-0.12 - this.leftArm.rotation.z) * armBlend;
      this.rightArm.rotation.z += (0.12 - this.rightArm.rotation.z) * armBlend;
    }

    // 腳底接觸陰影貼齊地面並隨跳躍高度縮放
    this.shadowDisc.position.y = -this.position.y + 0.02;
    const shadowScale = Math.max(0.45, 1 - this.position.y * 0.14);
    this.shadowDisc.scale.setScalar(shadowScale);
    this.shadowDisc.material.opacity = 0.22 * shadowScale;

    this.group.position.copy(this.position);
    this.group.rotation.y = this.facingAngle;
  }

  _updateKiAura(dt) {
    if (!this.auraGroup) return;

    this.auraTime += dt;
    if (this.auraBurstTimer > 0) {
      this.auraBurstTimer = Math.max(0, this.auraBurstTimer - dt);
    }

    const active = this.skin === 'goku' && (this.isChargingKi || this.isSuperSaiyan || this.kiCharge > 0.04);
    this.auraGroup.visible = active;
    if (this._auraFlickerT > 0) {
      this._auraFlickerT = Math.max(0, this._auraFlickerT - dt);
      // 舞空術結束：氣場忽明忽暗後回到平常
      if (active && Math.sin(this._auraFlickerT * 55) < -0.1) this.auraGroup.visible = false;
    }
    if (!active) {
      if (this.kiLight) this.kiLight.intensity = 0;
      return;
    }

    // 變身爆發：持續 0.72s（原 0.48 的 1.5 倍），峰值縮放 3.5（原 1.75 的兩倍）
    const burst = this.auraBurstTimer > 0 ? 1 + (this.auraBurstTimer / 0.72) * 2.5 : 1;
    const charging = this.isChargingKi;
    // 超賽變身後、未按 Q 的持續氣場約為原本的 45%；集氣與變身爆發維持滿強度
    const SSJ_IDLE_POWER = 0.45;
    let power;
    if (this.isSuperSaiyan) {
      if (charging || this.auraBurstTimer > 0) {
        power = 1.0;
      } else {
        // 鬆開 Q 後沿 kiCharge 衰減，平滑回到淡光暈
        power = SSJ_IDLE_POWER + (1 - SSJ_IDLE_POWER) * THREE.MathUtils.clamp(this.kiCharge, 0, 1);
      }
    } else {
      power = 0.25 + this.kiCharge * 0.85;
    }

    // 超賽狀態下按 Q 繼續集氣時，氣場光暈切換為藍色（白熱核心 → 金色／藍色邊緣）
    const isBlueMode = this.isSuperSaiyan && (this.isChargingKi || this.kiCharge > 0.04);
    if (this._lastAuraBlue !== isBlueMode) {
      this._lastAuraBlue = isBlueMode;
      if (isBlueMode) {
        this.ringMat?.color.setHex(0x3399ff);
        this.groundGlowMat?.color.setHex(0x66b8ff);
        this.kiParticleMat?.uniforms.uColor.value.setHex(0x7fd0ff);
        this.auraDomeMat?.uniforms.uColorInner.value.setHex(0xe4f7ff);
        this.auraDomeMat?.uniforms.uColorOuter.value.setHex(0x1670ff);
        this.kiLight?.color.setHex(0x3399ff);
      } else {
        this.ringMat?.color.setHex(0xffd24a);
        this.groundGlowMat?.color.setHex(0xffe08a);
        this.kiParticleMat?.uniforms.uColor.value.setHex(0xffe27a);
        this.auraDomeMat?.uniforms.uColorInner.value.setHex(0xffffff);
        this.auraDomeMat?.uniforms.uColorOuter.value.setHex(0xffb000);
        this.kiLight?.color.setHex(0xffcf40);
      }
    }

    // 地面氣浪：柔邊光環向外擴散並淡出
    const ringPulse = (this.auraTime * (charging ? 2.2 : 1.3)) % 1;
    const ringScale = (0.65 + ringPulse * 1.2) * power * burst;
    this.auraRing.scale.setScalar(ringScale);
    this.ringMat.opacity = (1 - ringPulse) * 0.55 * power;

    if (this.groundGlow) {
      const gp = 0.85 + 0.15 * Math.sin(this.auraTime * 7);
      this.groundGlow.scale.setScalar((0.8 + 0.5 * power) * burst * gp);
      this.groundGlowMat.opacity = Math.min(0.75, 0.38 * power * burst);
    }

    // 螺旋上升氣流粒子：僅在按住 Q 集氣或變身爆發時顯示；
    // 超賽變身後的持續閒置狀態只留氣罩與地面柔光，不顯示黃色亮點
    const showParticles = charging || this.auraBurstTimer > 0;
    if (this.kiParticles) this.kiParticles.visible = showParticles;
    if (showParticles && this.kiParticles && this.kiParticleState) {
      const posAttr = this.kiParticleGeo.getAttribute('position');
      const sizeAttr = this.kiParticleGeo.getAttribute('aSize');
      const alphaAttr = this.kiParticleGeo.getAttribute('aAlpha');
      const speedMul = (charging ? 1.6 : 1.0) * (0.8 + 0.4 * power) * (burst > 1 ? 1.5 : 1.0);
      const t = this.auraTime;
      for (let i = 0; i < this.kiParticleState.length; i++) {
        const st = this.kiParticleState[i];
        st.age += dt * speedMul;
        if (st.age >= st.life) this._respawnKiParticle(st);
        const u = st.age / st.life; // 0..1
        const y = 0.05 + u * st.rise * 1.45;
        // 半徑先略為收攏再外擴，像氣流被吸向身體後上衝
        const r = st.radius * (1.0 - 0.35 * Math.sin(Math.min(1, u * 1.4) * Math.PI * 0.5) + 0.5 * u * u) * burst;
        const a = st.angle + st.age * st.spin * 1.2;
        const nx = Math.sin(t * 2.3 + st.seed) * 0.14 + Math.sin(t * 5.1 + st.seed * 1.7) * 0.06;
        const nz = Math.cos(t * 2.1 + st.seed * 1.3) * 0.14 + Math.cos(t * 4.7 + st.seed * 0.9) * 0.06;
        posAttr.setXYZ(i, Math.cos(a) * r + nx * (0.4 + u), y, Math.sin(a) * r + nz * (0.4 + u));
        const fade = Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, u))), 0.8);
        const show = THREE.MathUtils.smoothstep(power, st.threshold * 0.8, st.threshold * 0.8 + 0.2);
        sizeAttr.setX(i, st.size * (0.55 + 1.1 * u) * (0.8 + 0.4 * power));
        alphaAttr.setX(i, fade * show * 0.85);
      }
      posAttr.needsUpdate = true;
      sizeAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
      // 依視窗高度與 FOV(40°) 估算點精靈像素尺寸
      const pr = Math.min(window.devicePixelRatio || 1, 1.5);
      this.kiParticleMat.uniforms.uPixelScale.value =
        (window.innerHeight * pr) / (2 * Math.tan(THREE.MathUtils.degToRad(20)));
    }

    if (this.auraDome && this.auraDomeMat) {
      this.auraDomeMat.uniforms.uTime.value = this.auraTime;
      this.auraDomeMat.uniforms.uPower.value = Math.min(1.2, power * burst);
      const domePulse = 1 + Math.sin(this.auraTime * 9) * 0.03;
      const domeScale = (0.78 + 0.26 * power) * burst * domePulse;
      this.auraDome.scale.set(0.95 * domeScale, 1.28 * domeScale, 0.95 * domeScale);
    }

    if (this.kiLight) {
      // 超賽閒置時只留極淡補光（原 5.4 → 約 0.9）；集氣／爆發才拉高，且光源在身體外側
      const lightT = THREE.MathUtils.clamp((power * Math.min(burst, 1.6) - 0.45) / 0.55, 0, 1);
      const lightBase = THREE.MathUtils.lerp(2.0, 7.0, lightT);
      this.kiLight.intensity = (lightBase + Math.sin(this.auraTime * 14) * 0.5 * lightT) * Math.min(1, 0.45 + lightT);
    }
  }

  _updateMendelShockwave(dt) {
    if (!this.mendelShockwaveGroup) return;

    if (this.shockwaveTimer <= 0) {
      this.mendelShockwaveGroup.visible = false;
      if (this.mendelFlashLight) this.mendelFlashLight.intensity = 0;
      return;
    }

    this.shockwaveTimer = Math.max(0, this.shockwaveTimer - dt);
    const elapsed = this.shockwaveDuration - this.shockwaveTimer;
    const totalProgress = Math.min(1, elapsed / this.shockwaveDuration);
    this.mendelShockwaveGroup.visible = true;

    for (const r of this.mendelRipples) {
      const localT = Math.max(0, Math.min(1, (elapsed - r.delay) / (this.shockwaveDuration - r.delay)));
      if (localT <= 0) {
        r.mesh.visible = false;
        continue;
      }
      r.mesh.visible = true;
      const eased = 1 - Math.pow(1 - localT, 2.2);
      const scale = 0.7 + eased * 6.2;
      r.mesh.scale.setScalar(scale);
      r.mat.opacity = (1 - localT) * 0.88;
    }

    if (this.mendelShockDome && this.mendelShockDomeMat) {
      const domeEase = 1 - Math.pow(1 - totalProgress, 2.5);
      const domeScale = 0.9 + domeEase * 4.4;
      this.mendelShockDome.scale.set(domeScale, domeScale * 0.72, domeScale);
      this.mendelShockDomeMat.uniforms.uOpacity.value = Math.max(0, (1 - totalProgress) * 0.42);
    }

    if (this.mendelFlashLight) {
      this.mendelFlashLight.intensity = (1 - totalProgress) * 24.0;
    }
  }
}
