import * as THREE from 'three';

/**
 * 孟德形態專用：按 E（觸控裝置則點小按鈕）在角色前方放置／收起
 * 一台 low-poly 白色折射式天文望遠鏡（造型對照 Celestron Libra 80500）。
 * 物件會留在場景中，換造型後也還在，再按一次 E 才移除。
 */
export class MendelTelescope {
  constructor(scene, player, options = {}) {
    this.scene = scene;
    this.player = player;
    this.collisionWorld = options.collisionWorld ?? null;
    this.camera = options.camera ?? null;
    this.isBlocked = options.isBlocked ?? (() => false);
    this.colliderLabel = '天文望遠鏡';
    this.group = null;
    this.toastTimer = 0;
    this.isTouchDevice =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0);

    this.promptEl = document.getElementById('telescope-prompt');
    this.promptTextEl = document.getElementById('telescope-prompt-text');
    this.toastEl = document.getElementById('telescope-toast');
    this.usePromptEl = document.getElementById('telescope-use-prompt');
    this.viewEl = document.getElementById('telescope-view');
    this.viewCloseEl = document.getElementById('telescope-view-close');
    this.viewing = false;
    this.nearUse = false;
    this._promptProj = new THREE.Vector3();
    this._promptDir = new THREE.Vector3();

    this.promptEl?.addEventListener('click', (e) => {
      e.preventDefault();
      if (this.player.skin === 'mendel' && !this.isBlocked()) this.toggle();
    });

    this.usePromptEl?.addEventListener('click', (e) => {
      e.preventDefault();
      if (this.nearUse && !this.viewing) this.enterView();
    });
    this.viewCloseEl?.addEventListener('click', (e) => {
      e.preventDefault();
      this.exitView();
    });

    this._onKeyDown = (e) => {
      if (e.repeat) return;
      // F／Esc：觀看或離開（F 另用於翻牆；靠近望遠鏡且無其他對話時優先觀看）
      if (e.code === 'KeyF' || (e.code === 'Escape' && this.viewing)) {
        if (this.viewing) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.exitView();
          return;
        }
        if (e.code === 'KeyF' && this.nearUse && !this.isBlocked()) {
          e.preventDefault();
          e.stopImmediatePropagation();
          this.enterView();
          return;
        }
      }
      if (e.code !== 'KeyE') return;
      if (this.player.skin !== 'mendel') return;
      if (this.isBlocked() && !this.viewing) return;
      e.preventDefault();
      this.toggle();
    };
    window.addEventListener('keydown', this._onKeyDown, true);
  }

  get placed() {
    return Boolean(this.group);
  }

  update(dt, viewMode = 'thirdperson') {
    const walk = viewMode === 'thirdperson' || viewMode === 'firstperson';
    const showPrompt =
      this.isTouchDevice &&
      this.player.skin === 'mendel' &&
      walk &&
      !this.isBlocked() &&
      !this.viewing;
    if (this.promptEl) {
      this.promptEl.classList.toggle('hidden', !showPrompt);
      if (this.promptTextEl) {
        this.promptTextEl.textContent = this.group ? '收起望遠鏡' : '放置望遠鏡';
      }
    }

    this.nearUse = false;
    if (this.group && walk && !this.viewing && !this.isBlocked()) {
      const ep = this._getEyepieceWorld();
      if (ep) {
        const dx = this.player.position.x - ep.x;
        const dz = this.player.position.z - ep.z;
        this.nearUse = dx * dx + dz * dz <= 1.8 * 1.8;
      }
    }
    this._positionUsePrompt(viewMode);

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastEl?.classList.add('hidden');
    }
  }


  _positionUsePrompt(viewMode) {
    const el = this.usePromptEl;
    if (!el) return;
    if (!this.nearUse) {
      el.classList.add('hidden');
      return;
    }

    let x;
    let y;
    let visible = true;
    if (viewMode === 'firstperson' || !this.camera) {
      // 第一人稱看不到自己的頭，改放在畫面中央略上方
      x = window.innerWidth * 0.5;
      y = window.innerHeight * 0.36;
    } else {
      const cam = this.camera;
      const headY = this.player.position.y + 2.32;
      const v = this._promptProj;
      v.set(this.player.position.x, headY, this.player.position.z);
      cam.getWorldDirection(this._promptDir);
      const ahead =
        (v.x - cam.position.x) * this._promptDir.x +
        (v.y - cam.position.y) * this._promptDir.y +
        (v.z - cam.position.z) * this._promptDir.z;
      v.project(cam);
      x = (v.x * 0.5 + 0.5) * window.innerWidth;
      y = (-v.y * 0.5 + 0.5) * window.innerHeight;
      const m = 24;
      visible =
        ahead > 0.2 &&
        x > m &&
        x < window.innerWidth - m &&
        y > m &&
        y < window.innerHeight - m;
    }

    el.classList.toggle('hidden', !visible);
    if (visible) {
      el.style.setProperty('--use-x', `${Math.round(x)}px`);
      el.style.setProperty('--use-y', `${Math.round(y)}px`);
    }
  }

  isPlayerNear() {
    return this.nearUse;
  }

  _getEyepieceWorld() {
    if (!this.group) return null;
    const v = (this.group.userData.eyepieceLocal || new THREE.Vector3(0, 1.6, 1.1)).clone();
    const tube = this.group.userData.tubeGroup;
    if (tube) {
      tube.updateMatrixWorld(true);
      tube.localToWorld(v);
    } else {
      this.group.updateMatrixWorld(true);
      this.group.localToWorld(v);
    }
    return v;
  }

  enterView() {
    if (!this.group || this.viewing) return;
    this.viewing = true;
    this.nearUse = false;
    this.usePromptEl?.classList.add('hidden');
    this.viewEl?.classList.remove('hidden');
    document.body.classList.add('telescope-viewing');
    if (this.viewCloseEl) {
      this.viewCloseEl.classList.toggle('hidden', !this.isTouchDevice);
    }
    this._restartFocusEffect();
  }

  exitView() {
    if (!this.viewing) return;
    this.viewing = false;
    this.viewEl?.classList.remove('is-focusing');
    this.viewEl?.classList.add('hidden');
    document.body.classList.remove('telescope-viewing');
  }

  _restartFocusEffect() {
    const el = this.viewEl;
    if (!el) return;
    el.classList.remove('is-focusing');
    // 強制回流，讓每次進入都重頭播放對焦動畫
    void el.offsetWidth;
    el.classList.add('is-focusing');
  }

  toggle() {
    if (this.group) this.remove();
    else this.place();
  }

  place() {
    if (this.group) this.remove();

    // 角色正面為本地 +Z，group.rotation.y = facingAngle 時，世界前方是 (sin, cos)。
    // 鏡筒物鏡在模型本地 -Z（仰角由 tubeGroup.rotation.x 負責），整座再轉 π，
    // 使物鏡朝向面對方向、目鏡朝向角色且距離可走到。
    const facing = this.player.facingAngle ?? 0;
    const fx = Math.sin(facing);
    const fz = Math.cos(facing);
    const yaw = facing + Math.PI;
    const dist = 2.25;
    const x = this.player.position.x + fx * dist;
    const z = this.player.position.z + fz * dist;

    // 放在目前腳底高度（站在屋頂或矮台上時，望遠鏡也放在上面）；前方若是更低的地面就放在該處地面
    const baseY = this.collisionWorld?.groundHeight
      ? this.collisionWorld.groundHeight(x, z, this.player.position.y + 0.35)
      : this.player.position.y;
    this.baseY = baseY;

    const group = this._buildModel();
    group.position.set(x, baseY, z);
    group.rotation.y = yaw;
    this.scene.add(group);
    this.group = group;

    if (this.collisionWorld) {
      // 較長鏡筒沿面向方向延伸，腳架跨距也加大
      this.collisionWorld.addBox(x, z, 1.6, 2.6, yaw, this.colliderLabel, baseY + 2.6, baseY, false);
    }
    this._showToast('已放下天文望遠鏡');
  }

  remove() {
    if (!this.group) return;
    this.scene.remove(this.group);
    this._disposeGroup(this.group);
    this.group = null;
    this._removeCollider();
    this.exitView();
    this.nearUse = false;
    this.usePromptEl?.classList.add('hidden');
    this._showToast('已收起天文望遠鏡');
  }

  dispose() {
    this.exitView();
    window.removeEventListener('keydown', this._onKeyDown, true);
    if (this.group) {
      this.scene.remove(this.group);
      this._disposeGroup(this.group);
      this.group = null;
      this._removeCollider();
    }
  }

  _showToast(text) {
    if (!this.toastEl) return;
    this.toastEl.textContent = text;
    this.toastEl.classList.remove('hidden');
    this.toastTimer = 1.8;
  }

  _removeCollider() {
    const world = this.collisionWorld;
    if (!world) return;
    const keep = (item) => item.label !== this.colliderLabel;
    if (Array.isArray(world.aabbs)) world.aabbs = world.aabbs.filter(keep);
    if (Array.isArray(world.obbs)) world.obbs = world.obbs.filter(keep);
  }

  _disposeGroup(root) {
    const mats = new Set();
    root.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const list = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of list) mats.add(m);
      }
    });
    for (const m of mats) {
      if (m.map) m.map.dispose();
      m.dispose();
    }
  }

  _makeLogoTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 64);
    // 小橘圓標 + 深灰字（低多邊形簡化的 Celestron 標示）
    ctx.beginPath();
    ctx.arc(22, 32, 14, 0, Math.PI * 2);
    ctx.fillStyle = '#e06a12';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(22, 32, 6, 0, Math.PI * 2);
    ctx.fillStyle = '#f4f2ee';
    ctx.fill();
    ctx.fillStyle = '#2a2c30';
    ctx.font = 'bold 28px "Arial", "Microsoft JhengHei", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('CELESTRON', 44, 34);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _makeLensTexture() {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    const c = size / 2;
    const g = ctx.createRadialGradient(c * 0.72, c * 0.62, 0, c, c, c);
    g.addColorStop(0.0, 'rgba(230, 245, 250, 1)');
    g.addColorStop(0.16, 'rgba(130, 185, 195, 0.95)');
    g.addColorStop(0.4, 'rgba(60, 110, 120, 0.95)');
    g.addColorStop(0.68, 'rgba(80, 55, 120, 0.7)');
    g.addColorStop(0.86, 'rgba(40, 80, 85, 0.95)');
    g.addColorStop(1.0, 'rgba(28, 36, 42, 1)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(c, c, c, 0, Math.PI * 2);
    ctx.fill();
    // 偏軸高光，模擬凸面反射
    const h = ctx.createRadialGradient(c * 0.38, c * 0.34, 0, c * 0.38, c * 0.34, c * 0.42);
    h.addColorStop(0.0, 'rgba(255, 255, 255, 0.65)');
    h.addColorStop(0.25, 'rgba(200, 230, 255, 0.22)');
    h.addColorStop(1.0, 'rgba(200, 230, 255, 0)');
    ctx.fillStyle = h;
    ctx.beginPath();
    ctx.arc(c * 0.38, c * 0.34, c * 0.42, 0, Math.PI * 2);
    ctx.fill();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /**
   * 對照 Celestron Libra 80500（80mm / 500mm 短白折射鏡）：
   * 亮白折射鏡筒（總長約為直徑 4～5 倍）、前方大口徑黑遮光罩與內縮鍍膜物鏡、後方黑色調焦座
   * （橘銅調焦輪與環）、90° 天頂鏡與目鏡、頂部紅點尋星鏡、
   * 白色抱箍、黑色單臂經緯儀與黑色三腳架＋中央置物盤。
   */
  _buildModel() {
    const matWhite = new THREE.MeshStandardMaterial({
      color: 0xf3f1ec,
      roughness: 0.18,
      metalness: 0.28,
    });
    const matBlack = new THREE.MeshStandardMaterial({
      color: 0x1a1c20,
      roughness: 0.42,
      metalness: 0.45,
    });
    const matMatteIn = new THREE.MeshStandardMaterial({
      color: 0x2a2e33,
      roughness: 0.86,
      metalness: 0.08,
    });
    const matBaffle = new THREE.MeshStandardMaterial({
      color: 0x3a3f46,
      roughness: 0.7,
      metalness: 0.18,
    });
    const matOrange = new THREE.MeshStandardMaterial({
      color: 0xe06a12,
      roughness: 0.32,
      metalness: 0.4,
    });
    const matCopper = new THREE.MeshStandardMaterial({
      color: 0xc56a2a,
      roughness: 0.28,
      metalness: 0.55,
    });
    const matSilver = new THREE.MeshStandardMaterial({
      color: 0xb9bdc4,
      roughness: 0.28,
      metalness: 0.7,
    });
    const matCell = new THREE.MeshStandardMaterial({
      color: 0x2c3036,
      roughness: 0.28,
      metalness: 0.72,
    });
    const matTray = new THREE.MeshStandardMaterial({
      color: 0x2a2d32,
      roughness: 0.55,
      metalness: 0.35,
    });
    const lensTex = this._makeLensTexture();
    const matGlass = new THREE.MeshPhysicalMaterial({
      map: lensTex,
      color: 0x9eb8b4,
      roughness: 0.08,
      metalness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
      reflectivity: 0.75,
      ior: 1.52,
      specularIntensity: 1.0,
      specularColor: 0xd8eef8,
      transparent: true,
      opacity: 0.96,
      emissive: 0x1c3a44,
      emissiveIntensity: 0.35,
      envMapIntensity: 1.0,
    });
    const matRubber = new THREE.MeshStandardMaterial({
      color: 0x121212,
      roughness: 0.9,
      metalness: 0.05,
    });
    const matLogo = new THREE.MeshStandardMaterial({
      map: this._makeLogoTexture(),
      color: 0xffffff,
      roughness: 0.3,
      metalness: 0.15,
      transparent: true,
    });

    const group = new THREE.Group();
    group.name = 'mendel-telescope';

    const add = (mesh, parent = group) => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };

    const alongNegZ = (mesh, z) => {
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.z = z;
      return mesh;
    };

    // ===== 尺寸：半徑維持 0.255，總長（含遮光罩）約為直徑的 4.3 倍 =====
    const tubeR = 0.255;
    const tubeLen = 1.82;
    const dewLen = 0.30;
    const tilt = 0.52;
    const half = tubeLen / 2;
    const dewFrontZ = -(half + dewLen * 0.72);
    const lensZ = -(half + 0.06);
    const focusZ = half + 0.04;
    const diagZ = half + 0.22;

    // ===== 三腳架：三腳自雲台底板下方 120° 對稱向外張開，置物盤與腳同角對正 =====
    const headY = 1.08;
    const headPlateH = 0.08;
    const headPlateR = 0.17;
    const attachR = 0.12;
    const attachY = headY - headPlateH * 0.5;
    const footR = 0.72;
    const footY = 0.03;
    const trayY = 0.44;
    const ang0 = 0.55;
    const angs = [0, 1, 2].map((i) => ang0 + (i / 3) * Math.PI * 2);

    add(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, headY - 0.08, 12), matBlack)).position.set(
      0,
      (headY - 0.08) / 2 + 0.04,
      0
    );
    const headPlate = add(new THREE.Mesh(new THREE.CylinderGeometry(headPlateR, headPlateR, headPlateH, 20), matBlack));
    headPlate.position.set(0, headY, 0);

    const footPts = [];
    const trayLegPts = [];
    for (const ang of angs) {
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      const attach = new THREE.Vector3(c * attachR, attachY, s * attachR);
      const foot = new THREE.Vector3(c * footR, footY, s * footR);
      footPts.push(foot);

      const dir = foot.clone().sub(attach);
      const mid = attach.clone().add(foot).multiplyScalar(0.5);
      const leg = add(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.032, dir.length(), 8), matBlack));
      leg.position.copy(mid);
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());

      const joint = add(new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), matSilver));
      joint.position.lerpVectors(attach, foot, 0.45);

      const cap = add(new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 6), matRubber));
      cap.scale.set(1, 0.4, 1);
      cap.position.set(foot.x, 0.02, foot.z);

      const u = (attachY - trayY) / (attachY - footY);
      trayLegPts.push(
        new THREE.Vector3(attach.x + (foot.x - attach.x) * u, trayY, attach.z + (foot.z - attach.z) * u)
      );
    }

    // ShapeGeometry 在 XY 平面，rot.x=-90° 後 z'=-y，故形狀的 y 取 -z 才能對正腳架
    const inward = 0.82;
    const trayShape = new THREE.Shape();
    for (let i = 0; i < 3; i++) {
      const p = trayLegPts[i];
      const x = p.x * inward;
      const z = p.z * inward;
      if (i === 0) trayShape.moveTo(x, -z);
      else trayShape.lineTo(x, -z);
    }
    trayShape.closePath();
    const tray = add(new THREE.Mesh(new THREE.ShapeGeometry(trayShape), matTray));
    tray.rotation.x = -Math.PI / 2;
    tray.position.y = trayY;

    for (let i = 0; i < 3; i++) {
      const a = trayLegPts[i];
      const b = trayLegPts[(i + 1) % 3];
      const ax = a.x * inward;
      const az = a.z * inward;
      const bx = b.x * inward;
      const bz = b.z * inward;
      const mid = new THREE.Vector3((ax + bx) / 2, trayY, (az + bz) / 2);
      const edgeDir = new THREE.Vector3(bx - ax, 0, bz - az);
      const bar = add(new THREE.Mesh(new THREE.BoxGeometry(edgeDir.length(), 0.016, 0.018), matBlack));
      bar.position.copy(mid);
      bar.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), edgeDir.clone().normalize());

      const vx = a.x * inward;
      const vz = a.z * inward;
      const armDir = new THREE.Vector3(a.x - vx, 0, a.z - vz);
      const armBar = add(
        new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.04, armDir.length()), 0.014, 0.016), matSilver)
      );
      armBar.position.set((vx + a.x) / 2, trayY, (vz + a.z) / 2);
      if (armDir.length() > 1e-4) {
        armBar.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), armDir.clone().normalize());
      }
    }

    // ===== 經緯儀雲台：托座承在鏡筒中段（平衡點）=====
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.10, 0.08, 14), matBlack)).position.set(0, headY + 0.07, 0);

    const arm = new THREE.Group();
    arm.position.set(0.0, headY + 0.16, 0);
    group.add(arm);
    const armPost = add(new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.22, 0.12), matBlack), arm);
    armPost.position.set(0.0, 0.10, 0.0);
    const armCradle = add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.10, 0.36), matBlack), arm);
    armCradle.position.set(0, 0.24, 0);

    const knobL = add(new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.05, 12), matCopper), arm);
    knobL.rotation.z = Math.PI / 2;
    knobL.position.set(-0.24, 0.20, 0);
    const knobR = add(new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.05, 12), matCopper), arm);
    knobR.rotation.z = Math.PI / 2;
    knobR.position.set(0.24, 0.20, 0);
    for (const side of [-1, 1]) {
      const cap = add(new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.012, 8), matSilver), arm);
      cap.rotation.z = Math.PI / 2;
      cap.position.set(side * 0.27, 0.20, 0);
    }

    const handle = new THREE.Group();
    handle.position.set(0.18, 0.04, 0.12);
    handle.rotation.x = 0.55;
    handle.rotation.z = -0.25;
    arm.add(handle);
    const shaft = add(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 8), matSilver), handle);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = 0.18;
    const grip = add(new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 8), matBlack), handle);
    grip.scale.set(1, 1, 1.35);
    grip.position.z = 0.36;

    const cradleTopY = headY + 0.16 + 0.29;
    const tubeGroup = new THREE.Group();
    tubeGroup.position.set(0, cradleTopY + tubeR * Math.cos(tilt), 0);
    tubeGroup.rotation.x = tilt;
    group.add(tubeGroup);
    group.userData.tubeGroup = tubeGroup;
    group.userData.eyepieceLocal = new THREE.Vector3(0, 0.55, diagZ);
    group.userData.objectiveLocal = new THREE.Vector3(0, 0, dewFrontZ);

    alongNegZ(add(new THREE.Mesh(new THREE.CylinderGeometry(tubeR, tubeR, tubeLen, 28), matWhite), tubeGroup), 0);

    const dewOuterR = tubeR * 1.13;
    const dewInnerR = tubeR * 1.05;
    alongNegZ(
      add(new THREE.Mesh(new THREE.CylinderGeometry(dewOuterR, tubeR * 1.02, dewLen, 28, 1, true), matBlack), tubeGroup),
      dewFrontZ + dewLen * 0.5
    );
    const dewInner = alongNegZ(
      add(
        new THREE.Mesh(new THREE.CylinderGeometry(dewInnerR, dewInnerR, dewLen * 0.92, 28, 1, true), matMatteIn),
        tubeGroup
      ),
      dewFrontZ + dewLen * 0.5 + 0.01
    );
    dewInner.material.side = THREE.BackSide;
    // 前端只有薄口緣（中空），不可做成實心蓋，否則正面會變成一塊黑盤
    alongNegZ(
      add(new THREE.Mesh(new THREE.CylinderGeometry(dewOuterR, dewOuterR, 0.018, 28, 1, true), matBlack), tubeGroup),
      dewFrontZ + 0.01
    );
    for (const t of [0.28, 0.52]) {
      const baffle = add(new THREE.Mesh(new THREE.TorusGeometry(dewInnerR * 0.97, 0.008, 8, 24), matBaffle), tubeGroup);
      baffle.position.z = dewFrontZ + dewLen * t;
    }

    // 鏡座只做中空壓環，避免實心圓柱把物鏡正面蓋成黑盤
    alongNegZ(
      add(new THREE.Mesh(new THREE.CylinderGeometry(tubeR * 0.98, tubeR * 0.98, 0.022, 28, 1, true), matCell), tubeGroup),
      lensZ - 0.006
    );
    const cellLip = add(new THREE.Mesh(new THREE.TorusGeometry(tubeR * 0.93, 0.01, 8, 28), matSilver), tubeGroup);
    cellLip.position.z = lensZ - 0.012;

    const glass = add(new THREE.Mesh(new THREE.CircleGeometry(tubeR * 0.9, 48), matGlass), tubeGroup);
    glass.position.z = lensZ;
    glass.rotation.x = Math.PI;
    glass.castShadow = false;

    const highlight = add(
      new THREE.Mesh(
        new THREE.CircleGeometry(tubeR * 0.28, 16),
        new THREE.MeshBasicMaterial({
          color: 0xe8f4ff,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
        })
      ),
      tubeGroup
    );
    highlight.position.set(-tubeR * 0.28, tubeR * 0.22, lensZ - 0.004);
    highlight.rotation.x = Math.PI;
    highlight.castShadow = false;
    highlight.receiveShadow = false;

    const logo = add(new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.09), matLogo), tubeGroup);
    logo.position.set(tubeR + 0.002, 0.0, -0.15);
    logo.rotation.y = Math.PI / 2;

    for (const z of [-0.22, 0.22]) {
      alongNegZ(
        add(new THREE.Mesh(new THREE.CylinderGeometry(tubeR + 0.024, tubeR + 0.024, 0.06, 22), matWhite), tubeGroup),
        z
      );
      const bolt = add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.05, 8), matSilver), tubeGroup);
      bolt.position.set(0, tubeR + 0.04, z);
    }

    alongNegZ(add(new THREE.Mesh(new THREE.CylinderGeometry(0.193, 0.226, 0.36, 22), matBlack), tubeGroup), focusZ);
    alongNegZ(add(new THREE.Mesh(new THREE.CylinderGeometry(0.204, 0.204, 0.022, 22), matOrange), tubeGroup), focusZ - 0.08);
    alongNegZ(add(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.02, 22), matOrange), tubeGroup), focusZ + 0.12);
    for (const side of [-1, 1]) {
      const wheel = add(new THREE.Mesh(new THREE.CylinderGeometry(0.077, 0.077, 0.055, 14), matOrange), tubeGroup);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side * 0.24, 0, focusZ);
    }

    const diagonal = new THREE.Group();
    diagonal.position.set(0, 0.06, diagZ);
    tubeGroup.add(diagonal);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.151, 16, 12), matBlack), diagonal).scale.set(1, 0.95, 1.05);
    const diagUp = add(new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.116, 0.248, 14), matBlack), diagonal);
    diagUp.position.y = 0.193;
    const eye = add(new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.099, 0.22, 14), matBlack), diagonal);
    eye.position.y = 0.42;
    const eyeRing = add(new THREE.Mesh(new THREE.CylinderGeometry(0.102, 0.102, 0.039, 14), matOrange), diagonal);
    eyeRing.position.y = 0.52;
    const eyeCup = add(new THREE.Mesh(new THREE.CylinderGeometry(0.083, 0.072, 0.055, 12), matRubber), diagonal);
    eyeCup.position.y = 0.58;

    const finder = new THREE.Group();
    finder.position.set(0, tubeR + 0.10, -0.15);
    tubeGroup.add(finder);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.055, 0.14), matBlack), finder).position.y = -0.03;
    alongNegZ(add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.061, 0.3, 12), matBlack), finder), 0.0);
    const finderFront = add(new THREE.Mesh(new THREE.CircleGeometry(0.044, 12), matSilver), finder);
    finderFront.position.z = -0.15;
    finderFront.rotation.x = Math.PI;
    const finderRear = add(new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.044, 0.082, 10), matBlack), finder);
    alongNegZ(finderRear, 0.18);
    const redDot = add(
      new THREE.Mesh(
        new THREE.CircleGeometry(0.022, 10),
        new THREE.MeshStandardMaterial({ color: 0xc62828, roughness: 0.3, emissive: 0x550000, emissiveIntensity: 0.4 })
      ),
      finder
    );
    redDot.position.set(0, 0.03, -0.04);
    redDot.rotation.x = -Math.PI / 2;

    return group;
  }
}
