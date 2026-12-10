import * as THREE from 'three';

const UNVISITED_COLOR = 0xf0a538;
const VISITED_COLOR = 0x38b37e;

// 進球特效：與超賽氣場相同風格的柔邊徑向／光環貼圖（加色混合）
let _scoreSoftTex = null;
let _scoreRingTex = null;

function getScoreSoftTexture() {
  if (_scoreSoftTex) return _scoreSoftTex;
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
  _scoreSoftTex = new THREE.CanvasTexture(canvas);
  _scoreSoftTex.colorSpace = THREE.SRGBColorSpace;
  return _scoreSoftTex;
}

function getScoreRingTexture() {
  if (_scoreRingTex) return _scoreRingTex;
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
  _scoreRingTex = new THREE.CanvasTexture(canvas);
  _scoreRingTex.colorSpace = THREE.SRGBColorSpace;
  return _scoreRingTex;
}

/**
 * 3D 景點發光地標與光柱管理器
 */
export class LandmarkManager {
  constructor(scene, landmarks = []) {
    this.landmarks = landmarks;
    this.visitedIds = new Set();
    this.beacons = [];
    this.elapsed = 0;

    const group = new THREE.Group();
    landmarks.forEach((lm, idx) => {
      const beacon = this._createBeacon(lm, idx);
      this.beacons.push(beacon);
      group.add(beacon.group);
    });
    scene.add(group);
  }

  _createBeacon(lm, idx) {
    const group = new THREE.Group();
    group.position.set(lm.x, 0, lm.z);

    const ringMat = new THREE.MeshBasicMaterial({
      color: UNVISITED_COLOR,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.55, 28), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    group.add(ring);

    const beamMat = new THREE.MeshBasicMaterial({
      color: UNVISITED_COLOR,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.15, 11.5, 18, 1, true), beamMat);
    beam.position.y = 5.8;
    group.add(beam);

    const diamondMat = new THREE.MeshStandardMaterial({
      color: UNVISITED_COLOR,
      emissive: UNVISITED_COLOR,
      emissiveIntensity: 0.65,
      roughness: 0.25,
      metalness: 0.2,
      flatShading: true,
    });
    const diamond = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), diamondMat);
    diamond.position.y = 3.2;
    diamond.castShadow = true;
    group.add(diamond);

    return {
      landmark: lm,
      index: idx,
      group,
      ring,
      ringMat,
      beamMat,
      diamond,
      diamondMat,
    };
  }

  markVisited(id) {
    if (this.visitedIds.has(id)) return false;
    this.visitedIds.add(id);
    const beacon = this.beacons.find((b) => b.landmark.id === id);
    if (beacon) {
      beacon.ringMat.color.setHex(VISITED_COLOR);
      beacon.beamMat.color.setHex(VISITED_COLOR);
      beacon.beamMat.opacity = 0.14;
      beacon.diamondMat.color.setHex(VISITED_COLOR);
      beacon.diamondMat.emissive.setHex(VISITED_COLOR);
    }
    return true;
  }

  update(dt, playerPosition, detectProximity = true) {
    this.elapsed += dt;
    let nearest = null;
    let bestDistSq = Infinity;

    for (const b of this.beacons) {
      const phase = this.elapsed * 2.2 + b.index * 0.9;
      b.diamond.rotation.y += dt * 1.5;
      b.diamond.position.y = 3.2 + Math.sin(phase) * 0.32;
      const pulse = 1 + Math.sin(phase * 1.3) * 0.08;
      b.ring.scale.set(pulse, pulse, 1);

      if (detectProximity) {
        const dx = playerPosition.x - b.landmark.x;
        const dz = playerPosition.z - b.landmark.z;
        const distSq = dx * dx + dz * dz;
        const r = b.landmark.radius ?? 6.0;
        if (distSq <= r * r && distSq < bestDistSq) {
          bestDistSq = distSq;
          nearest = b.landmark;
        }
      }
    }

    return nearest;
  }
}

/**
 * 依據 campus.json 動態繪製俯視小地圖
 */
export class MinimapRenderer {
  constructor(canvas, campusData, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.campusData = campusData;
    this.showLandmarks = options.showLandmarks ?? true;

    this.cssWidth = 166;
    this.cssHeight = 200;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = this.cssWidth * dpr;
    canvas.height = this.cssHeight * dpr;
    this.ctx.scale(dpr, dpr);

    this.worldMinX = -82;
    this.worldMaxX = 82;
    this.worldMinZ = -100;
    this.worldMaxZ = 100;

    // 預先將靜態校舍、庭園與球場繪製至離屏畫布，避免每幀重複重繪
    this.bgCanvas = document.createElement('canvas');
    this.bgCanvas.width = canvas.width;
    this.bgCanvas.height = canvas.height;
    const bgCtx = this.bgCanvas.getContext('2d');
    bgCtx.scale(dpr, dpr);
    this._renderStaticBackground(bgCtx);
  }

  _toCanvas(wx, wz) {
    const nx = (wx - this.worldMinX) / (this.worldMaxX - this.worldMinX);
    const nz = (wz - this.worldMinZ) / (this.worldMaxZ - this.worldMinZ);
    return [nx * this.cssWidth, nz * this.cssHeight];
  }

  _scaleLen(len) {
    return (len / (this.worldMaxX - this.worldMinX)) * this.cssWidth;
  }

  _renderStaticBackground(ctx) {
    ctx.fillStyle = '#efe7d8';
    ctx.fillRect(0, 0, this.cssWidth, this.cssHeight);

    const poly = this.campusData.base?.lotPolygon;
    if (Array.isArray(poly) && poly.length >= 3) {
      ctx.beginPath();
      poly.forEach(([x, z], i) => {
        const [cx, cy] = this._toCanvas(x, z);
        if (i === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      });
      ctx.closePath();
      ctx.fillStyle = '#e2d9c8';
      ctx.fill();
      ctx.strokeStyle = '#9b8770';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    for (const g of this.campusData.grounds || []) {
      const [cx, cy] = this._toCanvas(g.x, g.z);
      const w = this._scaleLen(g.width);
      const h = (g.depth / (this.worldMaxZ - this.worldMinZ)) * this.cssHeight;
      if (g.type === 'garden') ctx.fillStyle = '#8eb171';
      else if (g.type === 'asphalt') ctx.fillStyle = '#8b8d90';
      else ctx.fillStyle = '#d3cbbd';
      ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
    }

    for (const c of this.campusData.courts || []) {
      const [cx, cy] = this._toCanvas(c.x, c.z);
      const w = this._scaleLen(c.width);
      const h = (c.depth / (this.worldMaxZ - this.worldMinZ)) * this.cssHeight;
      ctx.fillStyle = '#337f78';
      ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
    }

    for (const cor of this.campusData.corridors || []) {
      const [x1, y1] = this._toCanvas(cor.x - cor.width / 2, cor.zStart);
      const [x2, y2] = this._toCanvas(cor.x + cor.width / 2, cor.zEnd);
      ctx.fillStyle = '#c8bfb0';
      ctx.fillRect(x1, y1, x2 - x1, y2 - y1);
    }

    for (const b of this.campusData.buildings || []) {
      const [cx, cy] = this._toCanvas(b.x, b.z);
      const w = this._scaleLen(b.width);
      const h = (b.depth / (this.worldMaxZ - this.worldMinZ)) * this.cssHeight;
      ctx.save();
      ctx.translate(cx, cy);
      if (b.rotationY) ctx.rotate(-b.rotationY);
      ctx.fillStyle = b.category === 'gym' ? '#4f8d88' : '#a85644';
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.restore();
    }
  }

  render(playerPos, playerFacing, visitedIds, activeLandmarkId = null) {
    const ctx = this.ctx;
    ctx.drawImage(this.bgCanvas, 0, 0, this.cssWidth, this.cssHeight);

    // 6. 地標點（僅於啟用踩點功能時繪製）
    if (this.showLandmarks) {
      for (const lm of this.campusData.landmarks || []) {
        const [lx, ly] = this._toCanvas(lm.x, lm.z);
        const visited = visitedIds.has(lm.id);
        const isActive = lm.id === activeLandmarkId;

        ctx.beginPath();
        ctx.arc(lx, ly, isActive ? 4.8 : 3.4, 0, Math.PI * 2);
        ctx.fillStyle = visited ? '#38b37e' : '#f0a538';
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      }
    }

    // 7. 玩家位置與朝向箭頭
    const [px, py] = this._toCanvas(playerPos.x, playerPos.z);
    ctx.save();
    ctx.translate(px, py);
    // facingAngle: Math.PI 朝向 -Z（上方），0 朝向 +Z（下方）
    ctx.rotate(Math.PI - playerFacing);
    ctx.beginPath();
    ctx.moveTo(0, -5.5);
    ctx.lineTo(4, 4);
    ctx.lineTo(0, 2);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fillStyle = '#c23b2b';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * 手機／觸控大螢幕虛擬搖桿
 */
export class VirtualJoystick {
  constructor(baseEl, knobEl, onChange) {
    this.baseEl = baseEl;
    this.knobEl = knobEl;
    this.onChange = onChange;
    this.activePointerId = null;
    this.maxRadius = 38;

    this._bindEvents();
  }

  _bindEvents() {
    this.baseEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.activePointerId !== null) return;
      this.activePointerId = e.pointerId;
      this.baseEl.setPointerCapture(e.pointerId);
      this._updateFromEvent(e);
    });

    this.baseEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.activePointerId) return;
      e.preventDefault();
      e.stopPropagation();
      this._updateFromEvent(e);
    });

    const reset = (e) => {
      if (e.pointerId !== this.activePointerId) return;
      this.activePointerId = null;
      this.knobEl.style.transform = 'translate(0px, 0px)';
      this.onChange(0, 0);
    };
    this.baseEl.addEventListener('pointerup', reset);
    this.baseEl.addEventListener('pointercancel', reset);
  }

  _updateFromEvent(e) {
    const rect = this.baseEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = e.clientX - cx;
    let dy = e.clientY - cy;
    const dist = Math.hypot(dx, dy);

    if (dist > this.maxRadius) {
      dx = (dx / dist) * this.maxRadius;
      dy = (dy / dist) * this.maxRadius;
    }

    this.knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
    this.onChange(dx / this.maxRadius, -dy / this.maxRadius);
  }
}

/**
 * 圍牆翻牆彩蛋與「被教官罵」過場演出管理器
 */
export class WallScoldCutscene {
  constructor(scene, camera, campusData, player) {
    this.scene = scene;
    this.camera = camera;
    this.walls = campusData.walls || [];
    this.lotPolygon = campusData.base?.lotPolygon || [];
    this.player = player;
    this.active = false;
    this.nearWall = null;
    this.elapsed = 0;
    this.cooldown = 0;

    this.insideLines = [
      '「同學！還沒放學你想翻牆溜去哪裡？！現在跟我去教官室寫自述表！」',
      '「翹課被我抓到了吧！書包背好，直接去教官室報到！」',
      '「想翻牆出去？別想了，馬上跟我去教官室反省！」',
    ];
    this.outsideLines = [
      '「同學！遲到了還想翻牆偷溜進來？！現在去教官室報到！」',
      '「別以為從圍牆翻進來我就沒看到！馬上跟我去教官室！」',
      '「這面牆已經裝了監視器啦！抓到了，跟我去教官室登記！」',
    ];
    this.insideIdx = 0;
    this.outsideIdx = 0;

    this.promptEl = document.getElementById('climb-prompt');
    this.dialogEl = document.getElementById('scold-dialog');
    this.dialogTextEl = document.getElementById('scold-text');
    this.dialogBtnEl = document.getElementById('scold-close-btn');

    this.instructor = this._createInstructorMesh();
    this.instructor.group.visible = false;
    this.scene.add(this.instructor.group);

    this.camPos = new THREE.Vector3();
    this.camLook = new THREE.Vector3();
    this._promptProj = new THREE.Vector3();
    this._promptDir = new THREE.Vector3();

    this._bindEvents();
  }

  _createInstructorMesh() {
    const group = new THREE.Group();

    const matSkin = new THREE.MeshStandardMaterial({ color: 0xefc097, roughness: 0.78 });
    const matUniform = new THREE.MeshStandardMaterial({ color: 0x6b6745, roughness: 0.76 }); // 卡其軍訓服
    const matPants = new THREE.MeshStandardMaterial({ color: 0x4b4a36, roughness: 0.8 });
    const matCap = new THREE.MeshStandardMaterial({ color: 0x575438, roughness: 0.75 });
    const matVisor = new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.4 });
    const matBadge = new THREE.MeshStandardMaterial({ color: 0xe3be4d, roughness: 0.35, metalness: 0.4 });
    const matBrow = new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 0.5 });

    // 雙腿
    for (const sx of [-0.18, 0.18]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.72, 0.26), matPants);
      leg.position.set(sx, 0.36, 0);
      leg.castShadow = true;
      group.add(leg);
    }

    // 軀幹
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.84, 0.42), matUniform);
    torso.position.y = 1.14;
    torso.castShadow = true;
    group.add(torso);

    // 左手叉腰
    const leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.62, 0.22), matUniform);
    leftArm.position.set(-0.5, 1.18, 0);
    leftArm.rotation.z = 0.26;
    leftArm.castShadow = true;
    group.add(leftArm);

    // 右手舉起指著學生罵（軸心在肩膀）
    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0.48, 1.46, 0);
    const rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.68, 0.22), matUniform);
    rightArm.position.set(0, -0.26, 0);
    rightArm.castShadow = true;
    rightArmPivot.add(rightArm);
    rightArmPivot.rotation.x = -1.35;
    group.add(rightArmPivot);

    // 頭部＋嚴肅八字眉＋教官大盤帽
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.84, 0);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.56, 0.56), matSkin);
    head.castShadow = true;
    headGroup.add(head);

    // 雙眼與怒眉
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.05), matBrow);
      eye.position.set(side * 0.13, 0.02, 0.28);
      headGroup.add(eye);

      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.045, 0.05), matBrow);
      brow.position.set(side * 0.13, 0.11, 0.285);
      brow.rotation.z = side * 0.28;
      headGroup.add(brow);
    }

    // 教官大盤帽
    const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.3, 0.22, 12), matCap);
    capTop.position.set(0, 0.35, -0.02);
    capTop.castShadow = true;
    headGroup.add(capTop);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.06, 0.26), matVisor);
    visor.position.set(0, 0.24, 0.26);
    headGroup.add(visor);

    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.06), matBadge);
    badge.position.set(0, 0.35, 0.31);
    headGroup.add(badge);

    group.add(headGroup);
    return { group, rightArmPivot, headGroup };
  }

  _bindEvents() {
    this.promptEl?.addEventListener('click', () => {
      if (!this.active && this.nearWall) this.startCutscene();
    });

    this.dialogBtnEl?.addEventListener('click', () => {
      if (this.active) this.endCutscene();
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyF' && !e.repeat && !this.active && this.nearWall) {
        if (this.shouldIgnoreUseKey?.()) return;
        this.startCutscene();
      } else if ((e.code === 'KeyE' || e.code === 'Escape' || e.code === 'Space') && !e.repeat && this.active) {
        e.preventDefault();
        this.endCutscene();
      }
    });
  }

  _isInsideCampus(px, pz) {
    const poly = this.lotPolygon;
    if (poly.length < 3) return true;
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, zi] = poly[i];
      const [xj, zj] = poly[j];
      const intersect = (zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  _getNearestWall(px, pz) {
    let best = null;
    let bestDist = Infinity;

    for (const w of this.walls) {
      const dx = w.x2 - w.x1;
      const dz = w.z2 - w.z1;
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 1e-4) continue;

      const t = Math.max(0, Math.min(1, ((px - w.x1) * dx + (pz - w.z1) * dz) / lenSq));
      const cx = w.x1 + t * dx;
      const cz = w.z1 + t * dz;
      const dist = Math.hypot(px - cx, pz - cz);

      if (dist < bestDist) {
        bestDist = dist;
        best = { dist, cx, cz };
      }
    }
    return best;
  }

  startCutscene() {
    if (this.active) return;
    this.active = true;
    this.elapsed = 0;
    this.promptEl?.classList.add('hidden');

    const px = this.player.position.x;
    const pz = this.player.position.z;

    // 教官出現在朝向校園中央（0, 0）方向 3.0 單位處，確保站在開闊處
    const toCenter = new THREE.Vector2(-px, -pz);
    if (toCenter.lengthSq() < 0.1) toCenter.set(0, -1);
    toCenter.normalize();

    const instX = px + toCenter.x * 3.0;
    const instZ = pz + toCenter.y * 3.0;
    this.instructor.group.position.set(instX, 0, instZ);
    this.instructor.group.rotation.y = Math.atan2(px - instX, pz - instZ);
    this.instructor.group.visible = true;

    // 學生轉向面對教官並低頭挨罵
    this.player.group.visible = true;
    this.player.facingAngle = Math.atan2(instX - px, instZ - pz);
    this.player.group.rotation.y = this.player.facingAngle;
    this.player.bodyPivot.rotation.x = 0.25;

    // 切換電影感側面雙人特寫視角
    const sideX = -toCenter.y;
    const sideZ = toCenter.x;
    const midX = (px + instX) / 2;
    const midZ = (pz + instZ) / 2;

    this.camPos.set(midX + sideX * 4.8 - toCenter.x * 0.6, 2.35, midZ + sideZ * 4.8 - toCenter.y * 0.6);
    this.camLook.set(midX, 1.45, midZ);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    if (this.dialogTextEl) {
      const isInside = this._isInsideCampus(px, pz);
      if (isInside) {
        this.dialogTextEl.textContent = this.insideLines[this.insideIdx % this.insideLines.length];
        this.insideIdx++;
      } else {
        this.dialogTextEl.textContent = this.outsideLines[this.outsideIdx % this.outsideLines.length];
        this.outsideIdx++;
      }
    }
    this.dialogEl?.classList.remove('hidden');
  }

  endCutscene() {
    this.active = false;
    this.cooldown = 2.0;
    this.instructor.group.visible = false;
    this.dialogEl?.classList.add('hidden');
    this.player.bodyPivot.rotation.x = 0;

    // 被教官帶回行政大樓（教官室方向）門口
    this.player.position.set(6.0, 0, 61.0);
    this.player.facingAngle = Math.PI;
    this.player.group.position.copy(this.player.position);
    this.player.group.rotation.y = this.player.facingAngle;
  }

  update(dt, viewMode, modalOpen = false) {
    if (this.cooldown > 0) this.cooldown = Math.max(0, this.cooldown - dt);

    if (this.active) {
      this.elapsed += dt;
      // 教官指著學生訓話動畫
      this.instructor.rightArmPivot.rotation.x = -1.45 + Math.sin(this.elapsed * 12) * 0.25;
      this.instructor.headGroup.rotation.z = Math.sin(this.elapsed * 6) * 0.06;
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return true;
    }

    const isWalkMode = viewMode === 'thirdperson' || viewMode === 'firstperson';
    if (!isWalkMode || modalOpen || this.cooldown > 0) {
      this.nearWall = null;
      this.promptEl?.classList.add('hidden');
      return false;
    }

    const nearest = this._getNearestWall(this.player.position.x, this.player.position.z);
    // 靠近望遠鏡時優先望遠鏡的 F，不顯示翻牆提示
    if (nearest && nearest.dist <= 2.4 && this.player.position.y < 1.2 && !this.shouldIgnoreUseKey?.()) {
      this.nearWall = nearest;
      this._positionClimbPrompt(viewMode);
    } else {
      this.nearWall = null;
      this.promptEl?.classList.add('hidden');
    }
    return false;
  }

  // 與望遠鏡使用提示相同：第三人稱投影到頭頂，第一人稱改放畫面中央略上方
  _positionClimbPrompt(viewMode) {
    const el = this.promptEl;
    if (!el) return;

    let x;
    let y;
    let visible = true;
    if (viewMode === 'firstperson' || !this.camera) {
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
}

/**
 * 光電籃球場：球籃取球、角色旁集氣條蓄力投籃（無拋物線、支援籃板打板進球）
 */
export class BasketballGame {
  constructor(scene, camera, basketballData, player, collisionWorld = null) {
    this.scene = scene;
    this.camera = camera;
    this.hoops = basketballData?.hoops || [];
    this.baskets = basketballData?.baskets || [];
    this.ballMesh = basketballData?.activeBall || null;
    this.flyingBalls = [];
    this.player = player;
    this.collisionWorld = collisionWorld;

    this.state = 'none'; // 'none' | 'held'
    this.score = 0;
    this.elapsed = 0;
    this.gravity = 18.0;

    this.isCharging = false;
    this.chargeLeftGround = false;
    this.power = 0;

    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.flyTimer = 0;
    this.scored = false;
    this.banked = false;

    this.promptEl = document.getElementById('shoot-prompt');
    this.scoreboardEl = document.getElementById('basketball-scoreboard');
    this.scoreEl = document.getElementById('shoot-score');
    this.powerMeterEl = document.getElementById('power-meter');
    this.powerFillEl = document.getElementById('power-fill');
    this.toastTimer = 0;
    this.currentViewMode = 'thirdperson';
    this.currentCamYaw = 0;
    this.currentCamPitch = 0;
    this.projVec = new THREE.Vector3();
    this.fpTempVec = new THREE.Vector3();
    this.fpHands = this._createFirstPersonHands();
    this.scene.add(this.fpHands);
    this.scoreFxList = [];
    this._ballRollAxis = new THREE.Vector3();

    this._bindEvents();
  }

  _createFirstPersonHands() {
    const group = new THREE.Group();
    group.visible = false;
    group.rotation.order = 'YXZ';

    const matSleeve = new THREE.MeshStandardMaterial({ color: 0x2f4368, roughness: 0.72 });
    const matSkin = new THREE.MeshStandardMaterial({ color: 0xf4c7a1, roughness: 0.78 });

    const makeFpArm = (taper = 0.75) => {
      const arm = new THREE.Group();
      const pivot = new THREE.Group();
      // 四邊柱＝略帶錐度的方盒前臂；pivot 負責轉向與長度縮放
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(taper, 1, 1, 4), matSleeve);
      shaft.rotation.y = Math.PI / 4;
      pivot.add(shaft);
      arm.add(pivot);
      const hand = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), matSkin);
      arm.add(hand);
      arm.userData.shaftPivot = pivot;
      arm.userData.hand = hand;
      return arm;
    };

    this.fpLeftArm = makeFpArm(0.72);
    this.fpRightArm = makeFpArm(0.78);
    group.add(this.fpLeftArm, this.fpRightArm);
    this._fpArmStart = new THREE.Vector3();
    this._fpArmEnd = new THREE.Vector3();
    this._fpArmDir = new THREE.Vector3();
    return group;
  }

  // 參考 1024×483 的畫面比例，依目前相機 FOV／長寬比換算到鏡頭本地座標
  _fpLayoutToLocal(out, sx, sy, depth, refW = 1024, refH = 483) {
    const cam = this.camera;
    const fov = cam?.fov ?? 40;
    const aspect = cam?.aspect ?? window.innerWidth / window.innerHeight;
    const tanV = Math.tan(THREE.MathUtils.degToRad(fov * 0.5));
    const ndx = (sx / refW - 0.5) * 2;
    const ndy = (0.5 - sy / refH) * 2;
    out.set(ndx * depth * tanV * aspect, ndy * depth * tanV, -depth);
    return out;
  }

  _fpLayoutWidth(pxWidth, depth, refW = 1024) {
    const cam = this.camera;
    const fov = cam?.fov ?? 40;
    const aspect = cam?.aspect ?? window.innerWidth / window.innerHeight;
    const tanV = Math.tan(THREE.MathUtils.degToRad(fov * 0.5));
    return (pxWidth / refW) * 2 * depth * tanV * aspect;
  }

  // 粗短前臂：start→end 為鏡頭本地座標，baseW 為根部寬度
  _poseFpArm(arm, start, handPos, baseW, handSize = 0.08) {
    const dir = this._fpArmDir.copy(handPos).sub(start);
    const len = Math.max(0.08, dir.length());
    dir.multiplyScalar(1 / len);
    const inset = Math.min(0.055, len * 0.14);
    const shaftLen = Math.max(0.08, len - inset);
    const pivot = arm.userData.shaftPivot;
    const hand = arm.userData.hand;
    pivot.position.copy(start).addScaledVector(dir, shaftLen * 0.5);
    pivot.scale.set(baseW * 0.5, shaftLen, baseW * 0.42);
    pivot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    hand.position.copy(handPos);
    hand.scale.set(handSize * 1.05, handSize * 0.8, handSize * 0.95);
    hand.quaternion.copy(pivot.quaternion);
  }

  // 第一人稱灌籃吊框：雙手固定在籃框前緣，手臂由鏡頭相對的肩膀拉到握點。
  // 需在 FirstPersonCamera.update 之後呼叫，肩膀才會跟上當幀鏡頭。
  updateHangHands(viewMode) {
    const hoop = this.player.hangHoop;
    if (viewMode !== 'firstperson' || !this.player.isHangingOnRim || !hoop || !this.camera) return;
    this.camera.updateMatrixWorld(true);

    const R = 0.35; // 籃框半徑
    const gripX = 0.18;
    const gripZ = Math.sqrt(R * R - gripX * gripX);
    const side = hoop.facingZ; // 玩家看向 -facingZ，視角左側 = rimX - gripX * facingZ
    const gripY = hoop.rimWorldY + 0.035;
    const leftGrip = new THREE.Vector3(
      hoop.rimWorldX - gripX * side,
      gripY,
      hoop.rimWorldZ + hoop.facingZ * gripZ
    );
    const rightGrip = new THREE.Vector3(
      hoop.rimWorldX + gripX * side,
      gripY,
      hoop.rimWorldZ + hoop.facingZ * gripZ
    );
    const leftShoulder = new THREE.Vector3(-0.17, -0.34, -0.22).applyMatrix4(this.camera.matrixWorld);
    const rightShoulder = new THREE.Vector3(0.17, -0.34, -0.22).applyMatrix4(this.camera.matrixWorld);

    // 手臂直接用世界座標擺放
    this.fpHands.visible = true;
    this.fpHands.position.set(0, 0, 0);
    this.fpHands.rotation.set(0, 0, 0);
    this.fpHands.updateMatrixWorld(true);
    this._poseFpArm(this.fpLeftArm, leftShoulder, leftGrip, 0.14, 0.12);
    this._poseFpArm(this.fpRightArm, rightShoulder, rightGrip, 0.14, 0.12);
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (
        e.code === 'Space' &&
        !e.repeat &&
        this.state === 'held' &&
        !this.isCharging &&
        this.player.isGrounded &&
        !this.player.isHangingOnRim
      ) {
        this._startCharge();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space' && this.isCharging) {
        this._releaseShot();
      }
    });

    window.addEventListener('blur', () => {
      this.isCharging = false;
      this.powerMeterEl?.classList.add('hidden');
    });

    if (this.promptEl) {
      this.promptEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (this.state === 'held' && !this.isCharging && this.player.isGrounded) {
          this.player.jump?.();
          this._startCharge();
        }
      });
      const releasePtr = () => {
        if (this.isCharging) this._releaseShot();
      };
      this.promptEl.addEventListener('pointerup', releasePtr);
      this.promptEl.addEventListener('pointercancel', releasePtr);
    }
  }

  _startCharge() {
    this.isCharging = true;
    this.chargeLeftGround = false;
    this.power = 0;
  }

  _getAimDirection() {
    if (this.currentViewMode === 'firstperson') {
      return {
        dirX: -Math.sin(this.currentCamYaw),
        dirZ: -Math.cos(this.currentCamYaw),
      };
    }
    return {
      dirX: Math.sin(this.player.facingAngle),
      dirZ: Math.cos(this.player.facingAngle),
    };
  }

  _findAlignedHoop(dirX, dirZ) {
    const px = this.player.position.x;
    const pz = this.player.position.z;

    let bestHoop = null;
    let bestScore = -Infinity;

    for (const h of this.hoops) {
      const dx = h.rimWorldX - px;
      const dz = h.rimWorldZ - pz;
      const dist = Math.hypot(dx, dz);
      if (dist > 26 || dist < 0.8) continue;

      const dot = (dx * dirX + dz * dirZ) / dist;
      if (dot >= 0.85) {
        const rank = dot - dist * 0.01;
        if (rank > bestScore) {
          bestScore = rank;
          bestHoop = { hoop: h, dist };
        }
      }
    }
    return bestHoop;
  }

  _spawnFlyingBall(x, y, z, vx, vy, vz, scored = false) {
    if (!this.ballMesh) return;
    const mesh = this.ballMesh.clone();
    mesh.position.set(x, y, z);
    mesh.visible = true;
    mesh.castShadow = true;
    this.scene.add(mesh);
    this.flyingBalls.push({
      mesh,
      vx,
      vy,
      vz,
      flyTimer: 0,
      scored,
      banked: false,
      settled: false,
      fading: false,
      fade: 0,
    });
    this._enforceLooseCap();
  }

  _beginLooseFade(fb) {
    if (!fb || fb.fading) return;
    fb.fading = true;
    fb.fade = 0;
    const mat = fb.mesh.material;
    if (mat && !mat.userData?.looseCloned) {
      fb.mesh.material = mat.clone();
      fb.mesh.material.transparent = true;
      fb.mesh.material.userData.looseCloned = true;
    }
  }

  _enforceLooseCap() {
    const live = this.flyingBalls.filter((b) => !b.fading);
    if (live.length <= 10) return;
    // 一次只開始消除一顆（最舊的），其餘等這顆淡出後再檢查
    if (this.flyingBalls.some((b) => b.fading)) return;
    this._beginLooseFade(live[0]);
  }

  _disposeLooseBall(fb) {
    this.scene.remove(fb.mesh);
    if (fb.mesh.material?.userData?.looseCloned) {
      fb.mesh.material.dispose();
    }
  }

  _clearFlyingBalls() {
    for (const fb of this.flyingBalls) this._disposeLooseBall(fb);
    this.flyingBalls.length = 0;
  }

  // 舉手觸框高度：腳底 y（含當下起跳高度）＋肩膀高度＋手臂／手掌實際長度
  _getRaisedHandReachY() {
    const p = this.player;
    const arm = p.leftArm || p.rightArm;
    let shoulderY = 1.34;
    let reach = 0.56;
    if (arm) {
      shoulderY = arm.position.y;
      let tip = 0;
      arm.traverse((obj) => {
        if (obj === arm || !obj.isMesh) return;
        const params = obj.geometry?.parameters || {};
        let ext = Math.abs(obj.position.y);
        if (params.height) {
          ext = Math.max(ext, -obj.position.y + (params.height * 0.5) * Math.abs(obj.scale?.y || 1));
        }
        if (params.radius) {
          const r = params.radius * Math.max(obj.scale?.x || 1, obj.scale?.y || 1, obj.scale?.z || 1);
          ext = Math.max(ext, -obj.position.y + r);
        }
        if (ext > tip) tip = ext;
      });
      if (tip > 0.2) reach = tip;
    }
    return p.position.y + shoulderY + reach;
  }

  _canDunkOnHoop(hoop) {
    // 籃框環半徑 0.35；手要進入環附近 0.25，且高度至少到框下 0.1
    const rimR = 0.35;
    const horiz = Math.hypot(
      this.player.position.x - hoop.rimWorldX,
      this.player.position.z - hoop.rimWorldZ
    );
    const handY = this._getRaisedHandReachY();
    return horiz <= rimR + 0.25 && handY >= hoop.rimWorldY - 0.1;
  }

  _tryPickupLooseBall() {
    if (this.state === 'held') return false;
    const px = this.player.position.x;
    const pz = this.player.position.z;
    const maxR2 = 0.8 * 0.8;
    for (let i = 0; i < this.flyingBalls.length; i++) {
      const fb = this.flyingBalls[i];
      if (fb.fading) continue;
      // 只撿接近地面的球，飛行中的不撿
      if (fb.mesh.position.y > 0.95) continue;
      const dx = px - fb.mesh.position.x;
      const dz = pz - fb.mesh.position.z;
      if (dx * dx + dz * dz <= maxR2) {
        this._disposeLooseBall(fb);
        this.flyingBalls.splice(i, 1);
        this.state = 'held';
        this.isCharging = false;
        if (this.ballMesh) this.ballMesh.visible = true;
        return true;
      }
    }
    return false;
  }

  _updateFlyingBalls(dt) {
    const groundY = 0.37;
    const radius = 0.24;
    const fadeDur = 0.3;
    for (let i = this.flyingBalls.length - 1; i >= 0; i--) {
      const fb = this.flyingBalls[i];
      fb.flyTimer += dt;

      if (!fb.settled && !fb.fading) {
        const prevY = fb.mesh.position.y;
        const prevZ = fb.mesh.position.z;
        fb.vy -= this.gravity * dt;
        fb.mesh.position.x += fb.vx * dt;
        fb.mesh.position.y += fb.vy * dt;
        fb.mesh.position.z += fb.vz * dt;

        // 籃板碰撞反彈
        for (const h of this.hoops) {
          if (fb.vz * h.facingZ < 0) {
            const prevSide = (prevZ - h.boardWorldZ) * h.facingZ;
            const currSide = (fb.mesh.position.z - h.boardWorldZ) * h.facingZ;
            if (prevSide >= 0.16 && currSide <= 0.28) {
              const hitX = Math.abs(fb.mesh.position.x - h.boardWorldX) <= h.boardHalfW + 0.18;
              const hitY = Math.abs(fb.mesh.position.y - h.boardWorldY) <= h.boardHalfH + 0.18;
              if (hitX && hitY) {
                fb.mesh.position.z = h.boardWorldZ + h.facingZ * 0.29;
                fb.vz = -fb.vz * 0.45;
                fb.vx *= 0.85;
                fb.vy = Math.min(fb.vy * 0.65, 1.5);
                fb.banked = true;
                break;
              }
            }
          }
        }

        // 碰到圍牆、建物、球架柱等：依法線反彈，避免穿出校園
        if (this.collisionWorld) {
          const pos = fb.mesh.position;
          const vel = { x: fb.vx, z: fb.vz };
          this.collisionWorld.bounceCircle(pos, vel, radius, pos.y, {
            restitution: 0.55,
            frictionKeep: 0.65,
            restSpeed: 0.45,
          });
          fb.vx = vel.x;
          fb.vz = vel.z;
        }

        // 檢查所有球框進球判定（由上往下穿過籃框）
        if (!fb.scored && fb.vy < 0) {
          for (const h of this.hoops) {
            if (prevY >= h.rimWorldY - 0.18 && fb.mesh.position.y <= h.rimWorldY + 0.12) {
              const distToRim = Math.hypot(
                fb.mesh.position.x - h.rimWorldX,
                fb.mesh.position.z - h.rimWorldZ
              );
              if (distToRim <= 0.56) {
                fb.scored = true;
                this.score += 1;
                h.netBounce = 1.0;
                this._renderScore();
                this._playScoreFx(h);
                break;
              }
            }
          }
        }

        // 落地反彈、摩擦減速後停在球場上
        if (fb.mesh.position.y <= groundY) {
          fb.mesh.position.y = groundY;
          if (fb.vy < 0) {
            if (Math.abs(fb.vy) < 1.15) fb.vy = 0;
            else fb.vy = -fb.vy * 0.6;
          }
          const hs = Math.hypot(fb.vx, fb.vz);
          const friction = 4.2;
          if (hs > 0) {
            const decel = friction * dt;
            if (decel >= hs) {
              fb.vx = 0;
              fb.vz = 0;
            } else {
              const k = (hs - decel) / hs;
              fb.vx *= k;
              fb.vz *= k;
            }
          }
          const hs2 = Math.hypot(fb.vx, fb.vz);
          if (fb.vy === 0 && hs2 < 0.15) {
            fb.vx = 0;
            fb.vz = 0;
            fb.settled = true;
          }
        }
      } else if (!fb.fading && !fb.settled) {
        // fading 球仍可維持最後位置
      }

      // 滾動旋轉：角速度 ≈ 水平速率 / 半徑，軸垂直於移動方向
      if (!fb.settled) {
        const hs = Math.hypot(fb.vx, fb.vz);
        if (hs > 0.02) {
          this._ballRollAxis.set(fb.vz, 0, -fb.vx).normalize();
          fb.mesh.rotateOnWorldAxis(this._ballRollAxis, (hs / radius) * dt);
        } else if (fb.mesh.position.y > groundY + 0.02) {
          fb.mesh.rotation.x += dt * 8;
          fb.mesh.rotation.z += dt * 5;
        }
      }

      if (fb.fading) {
        fb.fade += dt;
        const u = Math.min(1, fb.fade / fadeDur);
        fb.mesh.scale.setScalar(Math.max(0.01, 1 - u));
        if (fb.mesh.material) {
          fb.mesh.material.transparent = true;
          fb.mesh.material.opacity = 1 - u;
        }
        if (u >= 1) {
          this._disposeLooseBall(fb);
          this.flyingBalls.splice(i, 1);
          this._enforceLooseCap();
        }
      }
    }
  }

  _releaseShot() {
    if (!this.isCharging || this.state !== 'held' || !this.ballMesh) {
      this.isCharging = false;
      this.player.setChargingShot?.(false);
      return;
    }
    this.isCharging = false;
    this.player.triggerShootPose?.();
    this.powerMeterEl?.classList.add('hidden');

    this.state = 'none';
    const { dirX, dirZ } = this._getAimDirection();
    let sx, sy, sz;
    if (this.currentViewMode === 'firstperson') {
      // 從右上方持球位置出手，弧線才對得準眼前的籃框
      sx = this.ballMesh.position.x;
      sy = this.ballMesh.position.y;
      sz = this.ballMesh.position.z;
    } else {
      sx = this.player.position.x + dirX * 0.25;
      sy = this.player.position.y + 2.45; // 頭頂上方出手點
      sz = this.player.position.z + dirZ * 0.25;
    }
    this.ballMesh.visible = false;

    let vx, vy, vz;
    const aligned = this._findAlignedHoop(dirX, dirZ);
    if (aligned) {
      const { hoop, dist } = aligned;
      const miss = Math.max(0, 1 - this.power);
      const inSweetSpot = this.power >= 0.85;
      const distScale = inSweetSpot ? 1.0 : THREE.MathUtils.clamp(1 - miss * 0.48, 0.52, 0.96);
      const targetDist = dist * distScale;
      const aimDirX = (hoop.rimWorldX - sx) / (Math.hypot(hoop.rimWorldX - sx, hoop.rimWorldZ - sz) || 1);
      const aimDirZ = (hoop.rimWorldZ - sz) / (Math.hypot(hoop.rimWorldX - sx, hoop.rimWorldZ - sz) || 1);

      const lateralErr = inSweetSpot ? 0 : (miss - 0.15) * 1.15 * (Math.random() < 0.5 ? -1 : 1);
      const tx = sx + aimDirX * targetDist - aimDirZ * lateralErr;
      const tz = sz + aimDirZ * targetDist + aimDirX * lateralErr;
      const ty = hoop.rimWorldY;

      const apexY = Math.max(sy, ty) + 0.85 + Math.min(dist * 0.08, 1.15);
      vy = Math.sqrt(2 * this.gravity * (apexY - sy));
      const tUp = vy / this.gravity;
      const tDown = Math.sqrt(2 * (apexY - ty) / this.gravity);
      const flightTime = tUp + tDown;

      vx = (tx - sx) / flightTime;
      vz = (tz - sz) / flightTime;
    } else {
      const speed = 9.5 + this.power * 10.5;
      const pitch = 0.92;
      vx = dirX * speed * Math.cos(pitch);
      vz = dirZ * speed * Math.cos(pitch);
      vy = speed * Math.sin(pitch);
    }

    this._spawnFlyingBall(sx, sy, sz, vx, vy, vz, false);
  }

  _updatePowerBarPosition() {
    if (!this.powerMeterEl) return;
    if (this.currentViewMode === 'firstperson') {
      this.powerMeterEl.style.left = 'calc(50% + 90px)';
      this.powerMeterEl.style.top = '50%';
      this.powerMeterEl.style.transform = 'translateY(-50%)';
      return;
    }

    this.projVec.set(
      this.player.position.x,
      this.player.position.y + 1.4,
      this.player.position.z
    );
    this.projVec.project(this.camera);

    const screenX = (this.projVec.x * 0.5 + 0.5) * window.innerWidth;
    const screenY = (-this.projVec.y * 0.5 + 0.5) * window.innerHeight;
    const clampedX = Math.min(window.innerWidth - 52, Math.max(20, screenX + 44));
    const clampedY = Math.min(window.innerHeight - 90, Math.max(90, screenY));

    this.powerMeterEl.style.left = `${Math.round(clampedX)}px`;
    this.powerMeterEl.style.top = `${Math.round(clampedY)}px`;
    this.powerMeterEl.style.transform = 'translateY(-50%)';
  }


  _showToast() {
    // 已改由左上方記分板固定顯示進球數，不再於畫面上方跳出進球通知
  }

  _makeScoreSpriteMat(map, color, opacity) {
    return new THREE.SpriteMaterial({
      map,
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
  }

  _stopScoreFxForHoop(hoop) {
    if (!this.scoreFxList) return;
    for (let i = this.scoreFxList.length - 1; i >= 0; i--) {
      if (this.scoreFxList[i].hoop === hoop) {
        this._disposeScoreFxItem(this.scoreFxList[i], true);
        this.scoreFxList.splice(i, 1);
      }
    }
  }

  _disposeScoreFxItem(fx, restore = true) {
    if (restore) {
      if (fx.rimSaved?.mat) {
        fx.rimSaved.mat.emissive.setHex(fx.rimSaved.emissive);
        fx.rimSaved.mat.emissiveIntensity = fx.rimSaved.intensity;
      }
      for (const s of fx.boardSaved || []) {
        s.mat.emissive.setHex(s.emissive);
        s.mat.emissiveIntensity = s.intensity;
      }
    }
    for (const o of fx.objs || []) {
      this.scene.remove(o);
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    }
  }

  // 更新記分板數字並讓數字跳動一下
  _renderScore() {
    if (!this.scoreEl) return;
    this.scoreEl.textContent = this.score;
    const box = this.scoreEl.parentElement;
    if (box) {
      box.classList.remove('score-pop');
      void box.offsetWidth;
      box.classList.add('score-pop');
    }
  }

  _playScoreFx(hoop) {
    if (!hoop) return;
    this._stopScoreFxForHoop(hoop);

    const duration = 0.25; // 一瞬間的閃光（原 0.75）
    const softTex = getScoreSoftTexture();
    const ringTex = getScoreRingTexture();
    const objs = [];
    const rx = hoop.rimWorldX;
    const ry = hoop.rimWorldY;
    const rz = hoop.rimWorldZ;

    const rimMat = hoop.rimMat || hoop.rim?.material;
    const rimSaved = rimMat
      ? {
          mat: rimMat,
          emissive: rimMat.emissive ? rimMat.emissive.getHex() : 0x000000,
          intensity: rimMat.emissiveIntensity ?? 0,
        }
      : null;
    if (rimMat) {
      rimMat.emissive.setHex(0xffb020);
      rimMat.emissiveIntensity = 0;
    }

    const boardMats = [hoop.boardFaceMat, hoop.boardEdgeMat].filter(Boolean);
    const boardSaved = boardMats.map((m) => ({
      mat: m,
      emissive: m.emissive ? m.emissive.getHex() : 0x000000,
      intensity: m.emissiveIntensity ?? 0,
    }));
    for (const m of boardMats) {
      m.emissive.setHex(0xffe08a);
      m.emissiveIntensity = 0;
    }

    const ringMat = new THREE.MeshBasicMaterial({
      map: ringTex,
      color: 0xffc14a,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(rx, ry + 0.02, rz);
    ring.scale.setScalar(0.7);
    this.scene.add(ring);
    objs.push(ring);

    const burst = new THREE.Sprite(this._makeScoreSpriteMat(softTex, 0xffe08a, 0.85));
    burst.position.set(rx, ry, rz);
    burst.scale.setScalar(1.2);
    this.scene.add(burst);
    objs.push(burst);

    const sparkles = [];
    for (let i = 0; i < 8; i++) {
      const col = i % 2 === 0 ? 0xffd24a : 0xfff3c0;
      const s = new THREE.Sprite(this._makeScoreSpriteMat(softTex, col, 0.95));
      const ang = (i / 8) * Math.PI * 2 + Math.random() * 0.35;
      const speed = 1.55 + Math.random() * 1.15;
      s.position.set(rx, ry, rz);
      s.scale.setScalar(0.32 + Math.random() * 0.18);
      this.scene.add(s);
      objs.push(s);
      sparkles.push({
        sprite: s,
        vx: Math.cos(ang) * speed,
        vy: 0.45 + Math.random() * 1.5,
        vz: Math.sin(ang) * speed,
      });
    }

    const flashMat = new THREE.MeshBasicMaterial({
      map: softTex,
      color: 0xffe9a8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const bw = (hoop.boardHalfW ?? 0.88) * 2.1;
    const bh = (hoop.boardHalfH ?? 0.58) * 2.1;
    const flash = new THREE.Mesh(new THREE.PlaneGeometry(bw, bh), flashMat);
    flash.position.set(
      hoop.boardWorldX,
      hoop.boardWorldY,
      hoop.boardWorldZ + (hoop.facingZ || 0) * 0.05
    );
    if ((hoop.facingZ || 0) < 0) flash.rotation.y = Math.PI;
    this.scene.add(flash);
    objs.push(flash);

    if (!this.scoreFxList) this.scoreFxList = [];
    this.scoreFxList.push({
      hoop,
      t: 0,
      duration,
      rimSaved,
      boardSaved,
      ring,
      burst,
      sparkles,
      flash,
      objs,
    });
  }

  _updateScoreFx(dt) {
    if (!this.scoreFxList || this.scoreFxList.length === 0) return;
    for (let i = this.scoreFxList.length - 1; i >= 0; i--) {
      const fx = this.scoreFxList[i];
      fx.t += dt;
      const u = Math.min(1, fx.t / fx.duration);
      // 銳利起跳、迅速消退，火花與光環隨同一段時間結束
      const attack = 0.18;
      const flash = u < attack ? u / attack : Math.pow(Math.max(0, 1 - (u - attack) / (1 - attack)), 1.7);

      if (fx.rimSaved?.mat) fx.rimSaved.mat.emissiveIntensity = 1.85 * flash;
      for (const s of fx.boardSaved || []) s.mat.emissiveIntensity = 1.2 * flash;
      if (fx.flash) fx.flash.material.opacity = 0.72 * flash;
      if (fx.ring) {
        const rs = 0.65 + u * 2.15;
        fx.ring.scale.setScalar(rs);
        fx.ring.material.opacity = 0.95 * (1 - u) * (1 - u);
      }
      if (fx.burst) {
        fx.burst.scale.setScalar(1.05 + u * 2.35);
        fx.burst.material.opacity = 0.85 * (1 - u);
      }
      for (const sp of fx.sparkles || []) {
        sp.sprite.position.x += sp.vx * dt;
        sp.sprite.position.y += sp.vy * dt;
        sp.sprite.position.z += sp.vz * dt;
        sp.vy -= 2.2 * dt;
        const fade = (1 - u) * (1 - u);
        sp.sprite.material.opacity = 0.95 * fade;
        sp.sprite.scale.setScalar(0.22 + 0.28 * fade);
      }
      if (u >= 1) {
        this._disposeScoreFxItem(fx, true);
        this.scoreFxList.splice(i, 1);
      }
    }
  }

  update(dt, viewMode, camYaw = 0, camPitch = 0) {
    this.elapsed += dt;
    this.currentViewMode = viewMode;
    this.currentCamYaw = camYaw;
    this.currentCamPitch = camPitch;
    this._updateScoreFx(dt);
    const isWalkMode = viewMode === 'thirdperson' || viewMode === 'firstperson';

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastEl?.classList.add('hidden');
      }
    }

    // 籃網進球彈跳動畫
    for (const h of this.hoops) {
      if (h.netBounce && h.netBounce > 0) {
        h.netBounce = Math.max(0, h.netBounce - dt * 3.5);
        const s = 1 + Math.sin(h.netBounce * Math.PI * 2) * 0.25;
        h.net.scale.set(s, 1 - h.netBounce * 0.15, s);
      }
    }

    // 投出的球會留在球場上持續模擬（離開區域也不清除）
    this._updateFlyingBalls(dt);

    // 離開球場區域或切到上帝視角時只收回手上的球並解除抓籃框，場上的球留下
    if (!isWalkMode || this.player.position.z > -44 || this.player.isOnNimbus) {
      this.player.releaseRimHang?.();
      this.player.setJumpHoldingBall?.(false);
      this.fpHands.visible = false;
      if (this.state !== 'none') {
        this.state = 'none';
        this.isCharging = false;
        this.player.setChargingShot?.(false);
        if (this.ballMesh) this.ballMesh.visible = false;
      }
      this.promptEl?.classList.add('hidden');
      this.powerMeterEl?.classList.add('hidden');
      this.scoreboardEl?.classList.add('hidden');
      return;
    }

    // 進入籃球場區域即於左上方固定顯示記分板
    this.scoreboardEl?.classList.remove('hidden');

    // 手上沒球時：先撿場上接近的落地球，否則靠近球籃拿新球
    if (this.state !== 'held' && !this.player.isHangingOnRim) {
      if (!this._tryPickupLooseBall()) {
        for (const bk of this.baskets) {
          const dx = this.player.position.x - bk.x;
          const dz = this.player.position.z - bk.z;
          if (dx * dx + dz * dz <= 5.2) {
            this.state = 'held';
            this.isCharging = false;
            if (this.ballMesh) this.ballMesh.visible = true;
            break;
          }
        }
      }
    }

    // 按住空白鍵起跳時，若雙手高度與位置碰到籃框則抓框懸掛（持球時同步自動灌籃得分）
    if (!this.player.isGrounded && !this.player.isHangingOnRim && this.player.keys.has('Space')) {
      for (const h of this.hoops) {
        if (this._canDunkOnHoop(h)) {
          this.isCharging = false;
          this.player.setChargingShot?.(false);
          this.player.setJumpHoldingBall?.(false);
          this.powerMeterEl?.classList.add('hidden');
          this.promptEl?.classList.add('hidden');
          this.player.startRimHang?.(h);

          if (this.state === 'held' && this.ballMesh) {
            this.state = 'none';
            this.ballMesh.visible = false;
            this.score += 1;
            h.netBounce = 1.0;
            this._renderScore();
            this._playScoreFx(h);
            // 灌籃後球穿過籃網，再朝隨機左側或右側滾開，並帶一點朝場內的速度
            const side = Math.random() < 0.5 ? -1 : 1;
            const rollVx = side * (2 + Math.random());
            const rollVz = (h.facingZ || 1) * (0.5 + Math.random() * 0.7);
            this._spawnFlyingBall(h.rimWorldX, h.rimWorldY - 0.05, h.rimWorldZ, rollVx, -4.8, rollVz, true);
          }
          return;
        }
      }
    }

    if (this.state === 'held' && this.ballMesh) {
      const f = this.player.facingAngle;
      const isJumpHold = !this.player.isGrounded;
      this.player.setChargingShot?.(this.isCharging);
      this.player.setJumpHoldingBall?.(isJumpHold);

      if (viewMode === 'firstperson') {
        this.fpHands.visible = true;
        this.fpHands.position.set(
          this.player.position.x,
          this.player.position.y + 1.75,
          this.player.position.z
        );
        this.fpHands.rotation.y = camYaw;
        this.fpHands.rotation.x = camPitch;
        this.fpHands.updateMatrixWorld(true);

        // 第一人稱投籃預備（對照 1024×483 畫面紅框）：粗短前臂、球在右上。
        // 左手不必碰到球。
        const ball = this._fpLayoutToLocal(this.fpTempVec, 780, 120, 1.015);
        const leftStart = this._fpLayoutToLocal(this._fpArmStart, 190, 430, 0.50);
        const leftEnd = this._fpLayoutToLocal(this._fpArmEnd, 415, 115, 0.86);
        this._poseFpArm(this.fpLeftArm, leftStart, leftEnd, this._fpLayoutWidth(170, 0.50), 0.072);
        const rightStart = this._fpLayoutToLocal(this._fpArmStart, 800, 470, 0.64);
        const rightEnd = this._fpLayoutToLocal(this._fpArmEnd, 780, 270, 1.00);
        this._poseFpArm(this.fpRightArm, rightStart, rightEnd, this._fpLayoutWidth(130, 0.70), 0.078);
        this.fpHands.localToWorld(this.fpTempVec);
        this.ballMesh.position.copy(this.fpTempVec);
      } else {
        this.fpHands.visible = false;
        if (this.isCharging || isJumpHold) {
          // 集氣或持球跳躍時，雙手往斜上方抓球高舉
          const fwd = isJumpHold ? 0.36 : 0.22;
          const up = isJumpHold ? 2.16 : 2.34;
          this.ballMesh.position.set(
            this.player.position.x + Math.sin(f) * fwd,
            this.player.position.y + up,
            this.player.position.z + Math.cos(f) * fwd
          );
        } else {
          const dribble = Math.abs(Math.sin(this.elapsed * 7.5)) * 0.45;
          this.ballMesh.position.set(
            this.player.position.x + Math.sin(f) * 0.62 + Math.cos(f) * 0.34,
            this.player.position.y + 0.38 + dribble,
            this.player.position.z + Math.cos(f) * 0.62 - Math.sin(f) * 0.34
          );
        }
      }
      this.ballMesh.rotation.x += dt * 4;

      if (this.isCharging) {
        if (!this.player.isGrounded) {
          this.chargeLeftGround = true;
        } else if (this.chargeLeftGround) {
          this.chargeLeftGround = false;
        }
        const jumpV = this.player.getJumpSpeed?.() ?? this.player.jumpSpeed;
        const maxJumpH =
          (jumpV * jumpV) /
          (2 * Math.abs(this.player.gravity || 36));
        this.power = THREE.MathUtils.clamp(this.player.position.y / maxJumpH, 0, 1);
        this.powerMeterEl?.classList.remove('hidden');
        if (this.powerFillEl) {
          this.powerFillEl.style.height = `${Math.round(this.power * 100)}%`;
        }
        this._updatePowerBarPosition();
      } else {
        this.powerMeterEl?.classList.add('hidden');
      }

      this.promptEl?.classList.remove('hidden');
    } else {
      this.player.setJumpHoldingBall?.(false);
      if (viewMode === 'firstperson' && !this.player.isHangingOnRim && this.player.shootPoseTimer > 0) {
        this.fpHands.visible = true;
        this.fpHands.position.set(
          this.player.position.x,
          this.player.position.y + 1.75,
          this.player.position.z
        );
        this.fpHands.rotation.y = camYaw;
        this.fpHands.rotation.x = camPitch;
        // 出手後右手向上短暫延展，仍維持粗短前臂
        const leftStart = this._fpLayoutToLocal(this._fpArmStart, 180, 430, 0.50);
        const leftEnd = this._fpLayoutToLocal(this._fpArmEnd, 390, 90, 0.82);
        this._poseFpArm(this.fpLeftArm, leftStart, leftEnd, this._fpLayoutWidth(160, 0.50), 0.07);
        const rightStart = this._fpLayoutToLocal(this._fpArmStart, 800, 470, 0.64);
        const rightEnd = this._fpLayoutToLocal(this._fpArmEnd, 800, 160, 0.95);
        this._poseFpArm(this.fpRightArm, rightStart, rightEnd, this._fpLayoutWidth(124, 0.70), 0.075);
      } else {
        this.fpHands.visible = false;
      }
      this.promptEl?.classList.add('hidden');
      this.powerMeterEl?.classList.add('hidden');
    }
  }
}

/**
 * 跑步時畫面外框四周漫畫速度線特效
 */
export class SpeedLinesEffect {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas?.getContext('2d') || null;
    this.opacity = 0;
    this.timer = 0;
    this._resize();
    window.addEventListener('resize', () => this._resize());
  }

  _resize() {
    if (!this.canvas) return;
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = this.width;
    this.canvas.height = this.height;
  }

  _drawFrame() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    ctx.clearRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h / 2;
    const maxR = Math.hypot(cx, cy);
    const count = 28;

    ctx.lineCap = 'round';
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.12;
      // 僅在畫面外圍向內延伸，中央角色區保持乾淨
      const innerR = maxR * (0.46 + Math.random() * 0.2);
      const outerR = maxR * 1.05;

      const x1 = cx + Math.cos(angle) * innerR;
      const y1 = cy + Math.sin(angle) * innerR;
      const x2 = cx + Math.cos(angle) * outerR;
      const y2 = cy + Math.sin(angle) * outerR;

      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.strokeStyle = 'rgba(18, 14, 12, 0.78)';
      ctx.lineWidth = 2.2 + Math.random() * 2.0;
      ctx.stroke();
    }
  }

  update(dt, active) {
    if (!this.canvas) return;
    const target = active ? 1 : 0;
    this.opacity += (target - this.opacity) * (1 - Math.exp(-12 * dt));

    if (this.opacity < 0.02) {
      this.canvas.style.opacity = '0';
      return;
    }

    this.canvas.style.opacity = this.opacity.toFixed(2);
    this.timer += dt;
    if (this.timer >= 0.042) {
      this.timer = 0;
      this._drawFrame();
    }
  }
}

/**
 * 可切換顯示的地板座標格線與區域符號（A1–P20，每格 10×10 單位）
 */
export class CoordGridOverlay {
  constructor(scene) {
    this.visible = false;
    this.mesh = this._createGridMesh();
    this.mesh.visible = false;
    scene.add(this.mesh);

    this.toggleBtn = document.getElementById('grid-toggle-btn');
    this._bindEvents();
  }

  _createGridMesh() {
    const minX = -80;
    const maxX = 80;
    const minZ = -100;
    const maxZ = 100;
    const step = 2.5;

    const cols = (maxX - minX) / step; // 64 (A..BL)
    const rows = (maxZ - minZ) / step; // 80 (1..80)
    const cellPx = 50; // 3200x4000 確保相容所有顯示卡最大貼圖尺寸

    const canvas = document.createElement('canvas');
    canvas.width = cols * cellPx;
    canvas.height = rows * cellPx;
    const ctx = canvas.getContext('2d');

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 格線（0 軸紅線、10 單位粗線、5 單位中線、2.5 單位細線）
    for (let c = 0; c <= cols; c++) {
      const x = c * cellPx;
      const worldX = minX + c * step;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      if (worldX === 0) {
        ctx.strokeStyle = 'rgba(180, 48, 36, 0.85)';
        ctx.lineWidth = 3.5;
      } else if (Math.abs(worldX % 10) < 1e-4) {
        ctx.strokeStyle = 'rgba(30, 58, 95, 0.65)';
        ctx.lineWidth = 2.0;
      } else if (Math.abs(worldX % 5) < 1e-4) {
        ctx.strokeStyle = 'rgba(30, 58, 95, 0.42)';
        ctx.lineWidth = 1.2;
      } else {
        ctx.strokeStyle = 'rgba(30, 58, 95, 0.24)';
        ctx.lineWidth = 0.8;
      }
      ctx.stroke();
    }

    for (let r = 0; r <= rows; r++) {
      const y = r * cellPx;
      const worldZ = minZ + r * step;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(canvas.width, y);
      if (worldZ === 0) {
        ctx.strokeStyle = 'rgba(180, 48, 36, 0.85)';
        ctx.lineWidth = 3.5;
      } else if (Math.abs(worldZ % 10) < 1e-4) {
        ctx.strokeStyle = 'rgba(30, 58, 95, 0.65)';
        ctx.lineWidth = 2.0;
      } else if (Math.abs(worldZ % 5) < 1e-4) {
        ctx.strokeStyle = 'rgba(30, 58, 95, 0.42)';
        ctx.lineWidth = 1.2;
      } else {
        ctx.strokeStyle = 'rgba(30, 58, 95, 0.24)';
        ctx.lineWidth = 0.8;
      }
      ctx.stroke();
    }

    // 每格代號（A1..BL80）與中心座標
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let r = 0; r < rows; r++) {
      const rowLabel = r + 1;
      const worldCenterZ = minZ + r * step + step / 2;

      for (let c = 0; c < cols; c++) {
        const colLabel =
          c < 26
            ? String.fromCharCode(65 + c)
            : c < 52
              ? `A${String.fromCharCode(65 + (c - 26))}`
              : `B${String.fromCharCode(65 + (c - 52))}`;
        const worldCenterX = minX + c * step + step / 2;
        const cx = c * cellPx + cellPx / 2;
        const cy = r * cellPx + cellPx / 2;

        const code = `${colLabel}${rowLabel}`;
        const coordText = `${worldCenterX},${worldCenterZ}`;

        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(255, 252, 245, 0.9)';
        ctx.strokeText(code, cx, cy - 6);
        ctx.fillStyle = '#1b3b6f';
        ctx.fillText(code, cx, cy - 6);

        ctx.font = 'bold 8px system-ui, sans-serif';
        ctx.lineWidth = 2.5;
        ctx.strokeText(coordText, cx, cy + 8);
        ctx.fillStyle = '#8c2d1f';
        ctx.fillText(coordText, cx, cy + 8);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;

    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    const plane = new THREE.Mesh(new THREE.PlaneGeometry(maxX - minX, maxZ - minZ), mat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(0, 0.08, 0);
    plane.renderOrder = 2;
    return plane;
  }

  _bindEvents() {
    this.toggleBtn?.addEventListener('click', () => this.toggle());
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyM' && !e.repeat) {
        this.toggle();
      }
    });
  }

  toggle() {
    this.visible = !this.visible;
    this.mesh.visible = this.visible;
    this.toggleBtn?.classList.toggle('active', this.visible);
  }
}

/**
 * 步驟三整合探索 UI：探索進度條、靠近提示、景點介紹彈窗、小地圖、虛擬搖桿切換
 */
export class ExplorationUI {
  constructor(scene, campusData, player, options = {}) {
    this.enableLandmarks = options.enableLandmarks ?? false;
    this.landmarkManager = this.enableLandmarks
      ? new LandmarkManager(scene, campusData.landmarks || [])
      : null;
    this.minimap = new MinimapRenderer(document.getElementById('minimap-canvas'), campusData, {
      showLandmarks: this.enableLandmarks,
    });
    this.player = player;
    this.totalLandmarks = (campusData.landmarks || []).length;
    this.nearbyLandmark = null;
    this.modalOpen = false;

    this.progressBoxEl = document.querySelector('.progress-box');
    this.minimapLegendEl = document.querySelector('.minimap-legend');
    this.progressTextEl = document.getElementById('progress-text');
    this.progressFillEl = document.getElementById('progress-fill');
    this.progressDoneEl = document.getElementById('progress-complete');
    this.promptEl = document.getElementById('interact-prompt');
    this.promptNameEl = document.getElementById('prompt-landmark-name');

    if (!this.enableLandmarks) {
      if (this.progressBoxEl) this.progressBoxEl.classList.add('hidden');
      if (this.minimapLegendEl) this.minimapLegendEl.classList.add('hidden');
      if (this.promptEl) this.promptEl.classList.add('hidden');
    }

    this.modalEl = document.getElementById('landmark-modal');
    this.modalCategoryEl = document.getElementById('modal-category');
    this.modalTitleEl = document.getElementById('modal-title');
    this.modalSummaryEl = document.getElementById('modal-summary');
    this.modalDetailsEl = document.getElementById('modal-details');
    this.modalBadgeEl = document.getElementById('modal-visited-badge');
    this.modalCloseBtn = document.getElementById('modal-close-btn');

    this.joystickWrapEl = document.getElementById('joystick-wrap');
    this.joystickToggleBtn = document.getElementById('joystick-toggle-btn');

    this.joystick = new VirtualJoystick(
      document.getElementById('joystick-base'),
      document.getElementById('joystick-knob'),
      (x, y) => this.player.setVirtualInput(x, y)
    );

    const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this._setJoystickVisible(isTouchDevice);

    this._bindEvents();
    this._updateProgressUI();
  }

  _setJoystickVisible(visible) {
    this.joystickVisible = visible;
    this.joystickWrapEl.classList.toggle('hidden', !visible);
    this.joystickToggleBtn.classList.toggle('active', visible);
  }

  _bindEvents() {
    this.promptEl.addEventListener('click', () => {
      if (this.nearbyLandmark) this.openLandmarkModal(this.nearbyLandmark);
    });

    this.modalCloseBtn.addEventListener('click', () => this.closeModal());
    this.modalEl.addEventListener('click', (e) => {
      if (e.target === this.modalEl) this.closeModal();
    });

    this.joystickToggleBtn.addEventListener('click', () => {
      this._setJoystickVisible(!this.joystickVisible);
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyE' && !e.repeat) {
        if (this.modalOpen) {
          this.closeModal();
        } else if (this.nearbyLandmark && !this.player?.isOnNimbus) {
          this.openLandmarkModal(this.nearbyLandmark);
        }
      } else if (e.code === 'Escape' && this.modalOpen) {
        this.closeModal();
      }
    });
  }

  openLandmarkModal(lm) {
    this.modalOpen = true;
    this.landmarkManager.markVisited(lm.id);
    this._updateProgressUI();

    this.modalCategoryEl.textContent = lm.category || '校園景點';
    this.modalTitleEl.textContent = lm.name;
    this.modalSummaryEl.textContent = lm.summary;
    this.modalBadgeEl.textContent = '✓ 已探索打卡';

    this.modalDetailsEl.innerHTML = '';
    for (const item of lm.details || []) {
      const li = document.createElement('li');
      li.textContent = item;
      this.modalDetailsEl.appendChild(li);
    }

    this.modalEl.classList.remove('hidden');
    this.promptEl.classList.add('hidden');
  }

  closeModal() {
    this.modalOpen = false;
    this.modalEl.classList.add('hidden');
  }

  _updateProgressUI() {
    if (!this.landmarkManager) return;
    const count = this.landmarkManager.visitedIds.size;
    const total = this.totalLandmarks || 1;
    const pct = Math.round((count / total) * 100);

    this.progressTextEl.textContent = `探索進度：${count} / ${total}`;
    this.progressFillEl.style.width = `${pct}%`;

    if (count >= total && total > 0) {
      this.progressDoneEl.classList.remove('hidden');
    }
  }

  update(dt, viewMode, activeYaw) {
    if (this.enableLandmarks && this.landmarkManager) {
      const isWalkMode = viewMode === 'thirdperson' || viewMode === 'firstperson';
      this.nearbyLandmark = this.landmarkManager.update(dt, this.player.position, isWalkMode);

      if (this.nearbyLandmark && !this.modalOpen) {
        this.promptNameEl.textContent = this.nearbyLandmark.name;
        this.promptEl.classList.remove('hidden');
      } else {
        this.promptEl.classList.add('hidden');
      }
    }

    const heading = viewMode === 'firstperson' ? Math.PI + activeYaw : this.player.facingAngle;
    this.minimap.render(
      this.player.position,
      heading,
      this.landmarkManager ? this.landmarkManager.visitedIds : new Set(),
      this.nearbyLandmark?.id ?? null
    );
  }
}
