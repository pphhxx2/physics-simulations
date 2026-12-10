import * as THREE from 'three';

/**
 * 觔斗雲（悟空專用）／舞空術（超級賽亞人專用，共用同一套飛行控制）：
 * - 超級賽亞人沒有雲：空中按 Space 進入舞空術，原地浮空；移動時前傾加速飛行並拖出金色氣尾
 * - 在空中再按一次 Space 召喚，雲從遠方的天空沿弧線飛來接住角色（約 0.8 秒）
 * - 騎乘中 WASD 水平移動、按住 Space 上升、按住 E 下降（滑鼠與滾輪維持鏡頭操作）
 * - 再按 Q 跳下／解除，雲沿弧線向上遠去並淡出後移除
 */

const ENTER_TIME = 0.8;
const KI_ENTER_TIME = 0.4; // 舞空術起飛氣爆時間
const KI_SPEED_MULT = 2.2;
const EXIT_TIME = 0.85;
const MIN_FEET_Y = 0.95; // 雲底離地約 0.6
const MAX_FEET_Y = 40;
const CLOUD_TOP = 0.34; // 雲頂（站立面）在雲模型原點上方的高度
const RISE_SPEED = 6.5;
const FALL_SPEED = 6.5;

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}
function easeInCubic(t) {
  return t * t * t;
}
function easeInOut(t) {
  return t * t * (3 - 2 * t);
}

let _softTex = null;
function getSoftTexture() {
  if (_softTex) return _softTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,248,205,1)');
  grad.addColorStop(0.45, 'rgba(255,224,110,0.7)');
  grad.addColorStop(1, 'rgba(255,210,80,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  _softTex = new THREE.CanvasTexture(c);
  _softTex.colorSpace = THREE.SRGBColorSpace;
  return _softTex;
}

export class NimbusController {
  constructor(scene, player, options = {}) {
    this.scene = scene;
    this.player = player;
    this.domElement = options.domElement ?? null;
    this.getViewMode = options.getViewMode ?? (() => 'thirdperson');
    this.canSummon = options.canSummon ?? (() => true);
    this.isBlocked = options.isBlocked ?? (() => false);

    // 'nimbus'（悟空）| 'ki'（超賽舞空術）
    this.mode = 'nimbus';
    this.flightBlend = 0; // 舞空術：0 原地浮空 → 1 全速飛行姿勢
    // idle | arriving | riding
    this.phase = 'idle';
    this.phaseTime = 0;
    this.cloud = null; // 目前載人的雲
    this.leaving = []; // 正在離場的雲
    this.trail = [];
    this.trailPool = [];
    this.trailAcc = 0;

    this.vy = 0;
    this.hv = new THREE.Vector2();
    this.cooldown = 0;
    this.time = 0;
    this._startFeetY = 0;
    this._arriveStart = new THREE.Vector3();
    this._arriveSide = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._tmp2 = new THREE.Vector3();

    this.keyDown = false; // E 下降（上升改看 Space 是否按住）
    this.touchUp = false;
    this.touchDown = false;

    this.isTouchDevice =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0);
    this.touchWrapEl = document.getElementById('nimbus-touch');
    this.touchSummonEl = document.getElementById('nimbus-summon-btn');
    this.touchUpEl = document.getElementById('nimbus-up-btn');
    this.touchDownEl = document.getElementById('nimbus-down-btn');

    this._bindEvents();
  }

  get active() {
    return this.phase !== 'idle';
  }

  get riding() {
    return this.phase === 'riding';
  }

  // 目前造型對應的飛行方式：悟空 → 觔斗雲、超級賽亞人 → 舞空術，其餘不能飛
  _formMode() {
    const a = this.player.getAppearance?.() ?? this.player.skin;
    if (a === 'goku') return 'nimbus';
    if (a === 'ssj') return 'ki';
    return null;
  }

  _isGokuForm() {
    return this._formMode() !== null;
  }

  _bindEvents() {
    // 空中按 Space 召喚／發動（騎乘中 Space 改為上升，不在這裡處理）
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'Space' && this.phase === 'idle') {
        this.trySummon();
      } else if (e.code === 'KeyQ' && this.phase === 'riding') {
        e.preventDefault();
        this.dismount();
      }
    });

    // 騎乘升降：按住 Space 上升（見 drivePlayer）、按住 E 下降
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyE') this.keyDown = true;
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'KeyE') this.keyDown = false;
    });
    const clear = () => {
      this.keyDown = false;
      this.touchUp = false;
      this.touchDown = false;
    };
    window.addEventListener('pointercancel', clear);
    window.addEventListener('blur', clear);

    const holdBtn = (btn, key) => {
      if (!btn) return;
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this[key] = true;
      });
      const off = () => {
        this[key] = false;
      };
      btn.addEventListener('pointerup', off);
      btn.addEventListener('pointercancel', off);
      btn.addEventListener('pointerleave', off);
    };
    holdBtn(this.touchUpEl, 'touchUp');
    holdBtn(this.touchDownEl, 'touchDown');
    this.touchSummonEl?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.phase === 'riding') this.dismount();
      else if (this.phase === 'idle') this.trySummon();
    });
  }

  trySummon() {
    const p = this.player;
    if (this.cooldown > 0) return false;
    if (!this._formMode()) return false;
    if (p.isGrounded || p.isHangingOnRim) return false;
    if (p.position.y < 0.2) return false;
    const mode = this.getViewMode();
    if (mode !== 'thirdperson' && mode !== 'firstperson') return false;
    if (this.isBlocked() || !this.canSummon()) return false;
    this._summon();
    return true;
  }

  _summon() {
    this.mode = this._formMode() ?? 'nimbus';
    if (this.mode === 'ki') return this._summonKi();
    this.flightBlend = 0;
    const p = this.player;
    const cloud = this._buildCloud();
    this.cloud = cloud;
    this.scene.add(cloud.group);

    this.phase = 'arriving';
    this.phaseTime = 0;
    this._startFeetY = p.position.y;
    this.vy = 0;
    this.hv.set(0, 0);
    p.velocityY = 0;
    p.isOnNimbus = true;
    p.nimbusRide = this;
    p._nimbusFall = false;

    // 從玩家身後偏側、較高處約 25 單位外飛來
    const yaw = p.facingAngle ?? 0;
    const bx = -Math.sin(yaw);
    const bz = -Math.cos(yaw);
    const side = Math.random() < 0.5 ? -1 : 1;
    this._arriveSide.set(Math.cos(yaw) * side, 0, -Math.sin(yaw) * side);
    this._arriveStart.set(
      p.position.x + bx * 20 + this._arriveSide.x * 14,
      p.position.y + 11,
      p.position.z + bz * 20 + this._arriveSide.z * 14
    );
    cloud.group.position.copy(this._arriveStart);
    cloud.group.scale.setScalar(0.35);
    cloud.setOpacity(0.0);
    cloud.group.rotation.y = Math.atan2(
      p.position.x - this._arriveStart.x,
      p.position.z - this._arriveStart.z
    );
  }

  // 超級賽亞人舞空術：不需要雲，短暫氣爆後原地浮空
  _summonKi() {
    const p = this.player;
    this.cloud = null;
    this.phase = 'arriving';
    this.phaseTime = 0;
    this._startFeetY = p.position.y;
    this.vy = 0;
    this.hv.set(0, 0);
    this.flightBlend = 0;
    p.velocityY = 0;
    p.isOnNimbus = true;
    p.nimbusRide = this;
    p._nimbusFall = false;
    p.auraBurstTimer = 0.55; // 起飛氣爆
    for (let i = 0; i < 14; i++) {
      this._tmp.set(p.position.x, p.position.y + 0.9, p.position.z);
      this._spawnTrail(this._tmp, 1.4, 0.5, 0.45);
    }
  }

  dismount() {
    if (this.phase === 'idle') return;
    const p = this.player;
    const cloud = this.cloud;
    this.cloud = null;
    this.phase = 'idle';
    this.cooldown = 0.5;

    p.isOnNimbus = false;
    p.nimbusRide = null;
    p._nimbusFall = true;
    p.isGrounded = false;
    p.velocityY = this.mode === 'ki' ? Math.max(-3, Math.min(0, this.vy * 0.4)) : 5.2; // 觔斗雲：小跳再落下；舞空術：直接解除後受重力下墜
    if (this.mode === 'ki') p._auraFlickerT = 0.55; // 氣場閃爍收尾
    p._requireSpaceRelease = true; // 跳下的 Space 還按著時，要放開才能再起跳
    this.touchUp = false;
    this.touchDown = false;
    // 跳下時若仍按著 Q，需放開後才會開始集氣／切換
    p._kiJustTransformed = true;

    if (cloud) {
      cloud.leaveT = 0;
      cloud.leaveStart = cloud.group.position.clone();
      const yaw = cloud.group.rotation.y;
      cloud.leaveDir = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
      cloud.leaveSide = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(
        Math.random() < 0.5 ? -1 : 1
      );
      this.leaving.push(cloud);
    }
  }

  // 由 Player.update 在騎乘中呼叫：回傳移動資訊並更新玩家位置
  drivePlayer(dt, cameraYaw, resolveCollision) {
    const p = this.player;
    this.phaseTime += dt;

    if (this.phase === 'arriving') {
      // 暫緩下墜，像是被雲接住：緩慢起伏到雲上的站立高度
      const u = Math.min(1, this.phaseTime / (this.mode === 'ki' ? KI_ENTER_TIME : ENTER_TIME));
      const hover = this.mode === 'ki' ? Math.max(MIN_FEET_Y, this._startFeetY) : Math.max(MIN_FEET_Y, this._startFeetY - 0.25);
      p.position.y = THREE.MathUtils.lerp(this._startFeetY, hover, easeInOut(u));
      p.velocityY = 0;
      if (u >= 1) {
        this.phase = 'riding';
        this.phaseTime = 0;
      }
    }

    const speedMax = (p.runSpeed ?? 22) * (this.mode === 'ki' ? KI_SPEED_MULT : 2);
    const arriveScale = this.phase === 'arriving' ? (this.mode === 'ki' ? 0.2 : 0.45) : 1.0;
    const { inputX, inputZ, magnitude } = p._getMoveAxes();

    let tx = 0;
    let tz = 0;
    if (magnitude > 0.01) {
      const forwardX = -Math.sin(cameraYaw);
      const forwardZ = -Math.cos(cameraYaw);
      const rightX = Math.cos(cameraYaw);
      const rightZ = -Math.sin(cameraYaw);
      let dx = forwardX * inputZ + rightX * inputX;
      let dz = forwardZ * inputZ + rightZ * inputX;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      tx = dx * speedMax * magnitude * arriveScale;
      tz = dz * speedMax * magnitude * arriveScale;
    }
    const damp = 1 - Math.exp(-(magnitude > 0.01 ? 4.2 : 3.0) * dt);
    this.hv.x += (tx - this.hv.x) * damp;
    this.hv.y += (tz - this.hv.y) * damp;

    p.position.x += this.hv.x * dt;
    p.position.z += this.hv.y * dt;
    if (resolveCollision) resolveCollision(p.position, p.radius);
    p.position.x = THREE.MathUtils.clamp(p.position.x, p.bounds.minX, p.bounds.maxX);
    p.position.z = THREE.MathUtils.clamp(p.position.z, p.bounds.minZ, p.bounds.maxZ);

    const hs = Math.hypot(this.hv.x, this.hv.y);
    if (hs > 1.0) {
      const target = Math.atan2(this.hv.x, this.hv.y);
      let diff = target - p.facingAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.facingAngle += diff * (1 - Math.exp(-10 * dt));
    }

    if (this.phase === 'riding') {
      const wantUp = this.player.keys.has('Space') || this.touchUp;
      const wantDown = this.keyDown || this.touchDown;
      let vt = 0;
      if (wantUp && !wantDown) vt = RISE_SPEED;
      else if (wantDown && !wantUp) vt = -FALL_SPEED;
      this.vy += (vt - this.vy) * (1 - Math.exp(-4.5 * dt));
      p.position.y += this.vy * dt;
      if (p.position.y < MIN_FEET_Y) {
        p.position.y = MIN_FEET_Y;
        if (this.vy < 0) this.vy = 0;
      } else if (p.position.y > MAX_FEET_Y) {
        p.position.y = MAX_FEET_Y;
        if (this.vy > 0) this.vy = 0;
      }
    }

    if (this.mode === 'ki') {
      const target = THREE.MathUtils.clamp((hs - 4) / (speedMax * 0.35), 0, 1);
      this.flightBlend += (target - this.flightBlend) * (1 - Math.exp(-5.5 * dt));
    }

    return { speed: hs };
  }

  _buildCloud() {
    const group = new THREE.Group();
    group.name = 'nimbus';
    const geos = [];
    const mats = [];

    const matBody = new THREE.MeshStandardMaterial({
      color: 0xffd84a,
      emissive: new THREE.Color(0xffb81c),
      emissiveIntensity: 0.32,
      roughness: 0.85,
      metalness: 0,
      transparent: true,
    });
    const matTop = new THREE.MeshStandardMaterial({
      color: 0xfff0a0,
      emissive: new THREE.Color(0xffd24a),
      emissiveIntensity: 0.28,
      roughness: 0.9,
      metalness: 0,
      transparent: true,
    });
    const matWisp = new THREE.MeshStandardMaterial({
      color: 0xffe27a,
      emissive: new THREE.Color(0xffc230),
      emissiveIntensity: 0.3,
      roughness: 0.9,
      transparent: true,
    });
    mats.push(matBody, matTop, matWisp);

    const sphereGeo = new THREE.SphereGeometry(1, 14, 10);
    geos.push(sphereGeo);
    const puffs = [];
    const addPuff = (mat, x, y, z, r, sy = 0.62) => {
      const m = new THREE.Mesh(sphereGeo, mat);
      m.position.set(x, y, z);
      m.scale.set(r, r * sy, r);
      m.castShadow = true;
      m.userData.base = { x, y, z, r, sy, ph: Math.random() * 6.28 };
      group.add(m);
      puffs.push(m);
      return m;
    };

    // 底部較寬的黃雲團
    addPuff(matBody, 0.0, -0.05, 0.0, 0.95, 0.5);
    addPuff(matBody, 0.68, -0.08, 0.1, 0.62, 0.55);
    addPuff(matBody, -0.7, -0.06, -0.05, 0.64, 0.55);
    addPuff(matBody, 0.2, -0.1, 0.62, 0.58, 0.55);
    addPuff(matBody, -0.25, -0.1, -0.64, 0.6, 0.55);
    // 上方淺黃蓬鬆圓團（頂面略平，角色站在中央）
    addPuff(matTop, 0.4, 0.08, 0.35, 0.5, 0.6);
    addPuff(matTop, -0.45, 0.08, 0.3, 0.46, 0.6);
    addPuff(matTop, 0.0, 0.05, -0.45, 0.5, 0.58);
    addPuff(matTop, 0.7, 0.04, -0.2, 0.4, 0.6);
    addPuff(matTop, -0.72, 0.03, -0.25, 0.38, 0.6);
    addPuff(matTop, 0.0, 0.1, 0.0, 0.62, 0.5);
    // 向後拖曳的小雲尾（本地 -Z 為後方）
    addPuff(matWisp, 0.15, -0.02, -1.15, 0.38, 0.65);
    addPuff(matWisp, -0.1, 0.02, -1.55, 0.3, 0.65);
    addPuff(matWisp, 0.12, 0.08, -1.9, 0.22, 0.7);
    addPuff(matWisp, -0.05, 0.14, -2.2, 0.14, 0.7);

    const cloud = {
      group,
      puffs,
      mats,
      geos,
      leaveT: 0,
      setOpacity(o) {
        for (const m of mats) m.opacity = o;
      },
      dispose() {
        for (const g of geos) g.dispose();
        for (const m of mats) m.dispose();
      },
    };
    return cloud;
  }

  _spawnTrail(pos, scale = 1, life = 0.7, alpha = 0.6) {
    let s = this.trailPool.pop();
    if (!s) {
      const mat = new THREE.SpriteMaterial({
        map: getSoftTexture(),
        color: 0xffe27a,
        transparent: true,
        depthWrite: false,
        opacity: 0.0,
      });
      s = new THREE.Sprite(mat);
      this.scene.add(s);
    }
    s.visible = true;
    s.position.copy(pos);
    s.position.x += (Math.random() - 0.5) * 0.35;
    s.position.y += (Math.random() - 0.5) * 0.25;
    s.position.z += (Math.random() - 0.5) * 0.35;
    s.userData = { age: 0, life, scale, alpha };
    s.scale.setScalar(0.5 * scale);
    s.material.opacity = alpha;
    this.trail.push(s);
  }

  _updateTrail(dt) {
    for (let i = this.trail.length - 1; i >= 0; i--) {
      const s = this.trail[i];
      const d = s.userData;
      d.age += dt;
      const u = d.age / d.life;
      if (u >= 1) {
        s.visible = false;
        this.trail.splice(i, 1);
        this.trailPool.push(s);
        continue;
      }
      s.scale.setScalar((0.5 + u * 1.1) * d.scale);
      s.material.opacity = d.alpha * (1 - u) * (1 - u * 0.4);
    }
  }

  _animatePuffs(cloud, t, amp = 1) {
    for (const m of cloud.puffs) {
      const b = m.userData.base;
      const k = 1 + Math.sin(t * 2.2 + b.ph) * 0.045 * amp;
      m.scale.set(b.r * k, b.r * b.sy * (2 - k), b.r * k);
      m.position.y = b.y + Math.sin(t * 1.7 + b.ph) * 0.012 * amp;
    }
  }

  update(dt, viewMode = 'thirdperson') {
    this.time += dt;
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);
    const p = this.player;

    // 變換造型、切到上帝視角：自動跳下並讓雲離場
    if (this.active) {
      const mode = viewMode;
      if (this._formMode() !== this.mode || (mode !== 'thirdperson' && mode !== 'firstperson')) {
        this.dismount();
      }
    }

    // 載人的雲
    const c = this.cloud;
    if (c) {
      const bob = Math.sin(this.time * 2.4) * 0.035;
      const targetY = p.position.y - CLOUD_TOP + bob;
      if (this.phase === 'arriving') {
        const u = Math.min(1, this.phaseTime / ENTER_TIME);
        const t = easeOutCubic(u);
        const E = this._tmp.set(p.position.x, targetY, p.position.z);
        const S = this._arriveStart;
        // 二次貝茲曲線：控制點偏側且較高，形成弧線飛入
        const C = this._tmp2
          .copy(S)
          .lerp(E, 0.5)
          .addScaledVector(this._arriveSide, 9)
          .add(new THREE.Vector3(0, 7, 0));
        const a = 1 - t;
        c.group.position.set(
          a * a * S.x + 2 * a * t * C.x + t * t * E.x,
          a * a * S.y + 2 * a * t * C.y + t * t * E.y,
          a * a * S.z + 2 * a * t * C.z + t * t * E.z
        );
        c.group.scale.setScalar(0.35 + 0.65 * easeOutCubic(Math.min(1, u * 1.1)));
        c.setOpacity(Math.min(1, u * 4));
        // 朝向飛行方向（結束時對齊角色面向）
        const dirX = E.x - c.group.position.x;
        const dirZ = E.z - c.group.position.z;
        const flyYaw = Math.atan2(dirX, dirZ);
        const targetYaw = u > 0.55 ? p.facingAngle : flyYaw;
        let dy = targetYaw - c.group.rotation.y;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        c.group.rotation.y += dy * Math.min(1, dt * 9);
        this.trailAcc += dt * (70 * (1 - u * 0.6));
      } else {
        c.group.position.set(p.position.x, targetY, p.position.z);
        c.group.scale.setScalar(1);
        c.setOpacity(1);
        // 雲朝向跟隨角色面向
        let dy = p.facingAngle - c.group.rotation.y;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        c.group.rotation.y += dy * Math.min(1, dt * 8);
        const speed = Math.hypot(this.hv.x, this.hv.y);
        this.trailAcc += dt * (4 + Math.min(40, speed * 0.9));
      }
      this._animatePuffs(c, this.time, 1);
      while (this.trailAcc >= 1) {
        this.trailAcc -= 1;
        const back = this._tmp
          .set(-Math.sin(c.group.rotation.y), 0, -Math.cos(c.group.rotation.y))
          .multiplyScalar(1.6);
        this._spawnTrail(
          this._tmp2.copy(c.group.position).add(back),
          this.phase === 'arriving' ? 1.3 : 0.9,
          this.phase === 'arriving' ? 0.9 : 0.6
        );
      }
    }

    // 舞空術：飛行時身後拖出金色氣尾，速度越快越濃
    if (this.mode === 'ki' && this.phase !== 'idle') {
      const speed = Math.hypot(this.hv.x, this.hv.y);
      this.trailAcc += dt * (speed > 3 ? 6 + Math.min(34, speed * 0.7) * this.flightBlend : 0);
      while (this.trailAcc >= 1) {
        this.trailAcc -= 1;
        const inv = 1 / (speed || 1);
        this._tmp.set(
          p.position.x - this.hv.x * inv * 1.4,
          p.position.y + 1.0,
          p.position.z - this.hv.y * inv * 1.4
        );
        this._spawnTrail(this._tmp, 0.45 + this.flightBlend * 0.5, 0.45, 0.4);
      }
    }

    // 離場的雲：往上往前沿弧線飛走、縮小並淡出
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const lc = this.leaving[i];
      lc.leaveT += dt;
      const u = Math.min(1, lc.leaveT / EXIT_TIME);
      const t = easeInCubic(u * 0.85 + 0.15 * u);
      lc.group.position
        .copy(lc.leaveStart)
        .addScaledVector(lc.leaveDir, 26 * t)
        .addScaledVector(lc.leaveSide, 8 * Math.sin(u * Math.PI * 0.8) * t)
        .add(new THREE.Vector3(0, 18 * t, 0));
      lc.group.scale.setScalar(1 - 0.55 * u);
      lc.setOpacity(Math.max(0, 1 - u * u));
      // 機頭朝移動方向略往上仰
      lc.group.rotation.x = -0.35 * Math.min(1, u * 2);
      this._animatePuffs(lc, this.time, 1.4);
      this.trailAcc += 0; // 離場的雲額外灑出尾跡
      lc._tr = (lc._tr || 0) + dt * 70 * (1 - u);
      while (lc._tr >= 1) {
        lc._tr -= 1;
        const back = this._tmp
          .set(-Math.sin(lc.group.rotation.y), 0, -Math.cos(lc.group.rotation.y))
          .multiplyScalar(1.5);
        this._spawnTrail(this._tmp2.copy(lc.group.position).add(back), 1.2, 0.8);
      }
      if (u >= 1) {
        this.scene.remove(lc.group);
        lc.dispose();
        this.leaving.splice(i, 1);
      }
    }

    this._updateTrail(dt);
    this._updateTouchUI();
  }

  _updateTouchUI() {
    if (!this.touchWrapEl) return;
    const show = this.isTouchDevice && (this.active || (this._formMode() && !this.player.isGrounded));
    this.touchWrapEl.classList.toggle('hidden', !show);
    const riding = this.phase === 'riding';
    this.touchUpEl?.classList.toggle('hidden', !riding);
    this.touchDownEl?.classList.toggle('hidden', !riding);
    if (this.touchSummonEl) {
      const ki = this.active ? this.mode === 'ki' : this._formMode() === 'ki';
      this.touchSummonEl.textContent = ki ? (this.active ? '⬇ 解除' : '✨ 舞空術') : riding ? '⬇ 跳下' : '☁ 召喚觔斗雲';
    }
  }

  // 目前雲上站立面的碰撞高度（腳底往下略減，讓雲整體飛得比障礙高才算飛越）
  getCollisionFeetY() {
    return Math.max(0, this.player.position.y - 0.5);
  }

  dispose() {
    this.dismount();
    for (const lc of this.leaving) {
      this.scene.remove(lc.group);
      lc.dispose();
    }
    this.leaving.length = 0;
    for (const s of [...this.trail, ...this.trailPool]) {
      this.scene.remove(s);
      s.material.dispose();
    }
    this.trail.length = 0;
    this.trailPool.length = 0;
  }
}
