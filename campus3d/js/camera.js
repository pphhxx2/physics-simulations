import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/**
 * 第三人稱平滑跟隨鏡頭：
 * - 滑鼠拖曳 / 單指滑動旋轉視角
 * - 滾輪 / 雙指縮放視距
 * - 指數阻尼平滑跟隨目標角色
 */
export class ThirdPersonCamera {
  constructor(camera, domElement, options = {}) {
    this.camera = camera;
    this.domElement = domElement;
    this.enabled = options.enabled ?? true;

    this.yaw = options.initialYaw ?? 0;
    this.pitch = options.initialPitch ?? 0.46;
    this.distance = options.initialDistance ?? 15;

    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;
    this.targetDistance = this.distance;

    this.minPitch = options.minPitch ?? -0.45;
    this.maxPitch = options.maxPitch ?? 1.28;
    this.minDistance = options.minDistance ?? 3.6;
    this.maxDistance = options.maxDistance ?? 72;

    this.lookOffset = new THREE.Vector3(0, options.lookHeight ?? 1.45, 0);
    this.currentLookAt = new THREE.Vector3();
    this.desiredLookAt = new THREE.Vector3();
    this.initialized = false;

    this.rotateSpeed = options.rotateSpeed ?? 0.0055;
    this.zoomSpeed = options.zoomSpeed ?? 0.012;
    this.orbitDamping = options.orbitDamping ?? 12;
    this.followDamping = options.followDamping ?? 9;

    this.activePointers = new Map();
    this.lastPinchDistance = null;

    this._bindEvents();
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (!enabled) {
      this.activePointers.clear();
      this.lastPinchDistance = null;
    } else {
      this.initialized = false;
    }
  }

  _bindEvents() {
    const el = this.domElement;

    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if (e.button !== 0 && e.button !== 2 && e.pointerType === 'mouse') return;
      el.setPointerCapture(e.pointerId);
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.activePointers.size === 2) {
        this.lastPinchDistance = this._getPinchDistance();
      }
    });

    el.addEventListener('pointermove', (e) => {
      if (!this.enabled || !this.activePointers.has(e.pointerId)) return;
      const prev = this.activePointers.get(e.pointerId);
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.activePointers.size === 1) {
        this.targetYaw -= dx * this.rotateSpeed;
        this.targetPitch = THREE.MathUtils.clamp(
          this.targetPitch + dy * this.rotateSpeed,
          this.minPitch,
          this.maxPitch
        );
      } else if (this.activePointers.size === 2) {
        const dist = this._getPinchDistance();
        if (this.lastPinchDistance !== null) {
          const delta = this.lastPinchDistance - dist;
          this.targetDistance = THREE.MathUtils.clamp(
            this.targetDistance + delta * 0.05,
            this.minDistance,
            this.maxDistance
          );
        }
        this.lastPinchDistance = dist;
      }
    });

    const releasePointer = (e) => {
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size < 2) {
        this.lastPinchDistance = null;
      }
    };

    el.addEventListener('pointerup', releasePointer);
    el.addEventListener('pointercancel', releasePointer);

    el.addEventListener(
      'wheel',
      (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        this.targetDistance = THREE.MathUtils.clamp(
          this.targetDistance + e.deltaY * this.zoomSpeed,
          this.minDistance,
          this.maxDistance
        );
      },
      { passive: false }
    );

    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  _getPinchDistance() {
    const pts = Array.from(this.activePointers.values());
    if (pts.length < 2) return 0;
    const dx = pts[0].x - pts[1].x;
    const dy = pts[0].y - pts[1].y;
    return Math.hypot(dx, dy);
  }

  getYaw() {
    return this.yaw;
  }

  update(targetPosition, dt) {
    if (!this.enabled) return;

    this.desiredLookAt.copy(targetPosition).add(this.lookOffset);

    if (!this.initialized) {
      this.currentLookAt.copy(this.desiredLookAt);
      this.initialized = true;
    }

    const orbitAlpha = 1 - Math.exp(-this.orbitDamping * dt);
    const followAlpha = 1 - Math.exp(-this.followDamping * dt);

    this.yaw += (this.targetYaw - this.yaw) * orbitAlpha;
    this.pitch += (this.targetPitch - this.pitch) * orbitAlpha;
    this.distance += (this.targetDistance - this.distance) * orbitAlpha;

    this.currentLookAt.lerp(this.desiredLookAt, followAlpha);

    const horizontalDist = this.distance * Math.cos(this.pitch);
    const verticalOffset = this.distance * Math.sin(this.pitch);

    const camX = this.currentLookAt.x + horizontalDist * Math.sin(this.yaw);
    const camZ = this.currentLookAt.z + horizontalDist * Math.cos(this.yaw);
    const camY = Math.max(0.45, this.currentLookAt.y + verticalOffset);

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(this.currentLookAt);
  }
}

/**
 * 第一人稱視角鏡頭：
 * - 置於角色雙眼高度（Y = 1.75）
 * - 滑鼠拖曳 / 單指滑動環顧四周，移動方向自動對齊視線朝向
 */
export class FirstPersonCamera {
  constructor(camera, domElement, options = {}) {
    this.camera = camera;
    this.domElement = domElement;
    this.enabled = options.enabled ?? false;

    this.yaw = options.initialYaw ?? 0;
    this.pitch = options.initialPitch ?? 0.04;
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;

    this.minPitch = options.minPitch ?? -1.05;
    this.maxPitch = options.maxPitch ?? 1.15;
    this.eyeHeight = options.eyeHeight ?? 1.75;
    this.lookSpeed = options.lookSpeed ?? 0.0045;
    this.damping = options.damping ?? 18;

    this.activePointerId = null;
    this.lastPointer = { x: 0, y: 0 };
    this.lookTarget = new THREE.Vector3();

    // 灌籃吊框：由外部設定 hangHoop，眼睛降到籃框下方、朝向籃框，並限制轉頭範圍
    this.hangHoop = null;
    this.hangBlend = 0;
    this.hangYawLimit = options.hangYawLimit ?? THREE.MathUtils.degToRad(60);
    this.hangEyeBelowRim = options.hangEyeBelowRim ?? 0.4;
    this.hangEyeOutFromRim = options.hangEyeOutFromRim ?? 0.6;
    this.hangDefaultPitch = options.hangDefaultPitch ?? 0.82;
    this._hangWasActive = false;
    this._hangSavedPitch = 0;
    this._hangEye = new THREE.Vector3();
    this._hangCenterYaw = 0;

    this._bindEvents();
  }

  setEnabled(enabled, syncYaw = null) {
    this.enabled = enabled;
    this.activePointerId = null;
    if (enabled && syncYaw !== null) {
      this.yaw = syncYaw;
      this.targetYaw = syncYaw;
    }
  }

  _bindEvents() {
    const el = this.domElement;

    el.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      if (e.button !== 0 && e.button !== 2 && e.pointerType === 'mouse') return;
      if (this.activePointerId !== null) return;
      el.setPointerCapture(e.pointerId);
      this.activePointerId = e.pointerId;
      this.lastPointer = { x: e.clientX, y: e.clientY };
    });

    el.addEventListener('pointermove', (e) => {
      if (!this.enabled || e.pointerId !== this.activePointerId) return;
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      this.lastPointer = { x: e.clientX, y: e.clientY };

      this.targetYaw -= dx * this.lookSpeed;
      this.targetPitch = THREE.MathUtils.clamp(
        this.targetPitch - dy * this.lookSpeed,
        this.minPitch,
        this.maxPitch
      );
    });

    const release = (e) => {
      if (e.pointerId === this.activePointerId) {
        this.activePointerId = null;
      }
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
  }

  getYaw() {
    return this.yaw;
  }

  _updateHangState(dt) {
    const hoop = this.hangHoop;
    if (hoop) {
      // 站在球場側（籃板反方向）看向籃框；forward = (-sin yaw, -cos yaw)
      this._hangCenterYaw = hoop.facingZ > 0 ? 0 : Math.PI;
      this._hangEye.set(
        hoop.rimWorldX,
        hoop.rimWorldY - this.hangEyeBelowRim,
        hoop.rimWorldZ + hoop.facingZ * this.hangEyeOutFromRim
      );
      if (!this._hangWasActive) {
        this._hangWasActive = true;
        this._hangSavedPitch = this.targetPitch;
        this.targetPitch = this.hangDefaultPitch;
      }
      // 將目前／目標 yaw 一起折回最近的 2π 倍數，再把目標限制在籃框前 ±60°
      const raw = this.targetYaw - this._hangCenterYaw;
      const wrap = Math.PI * 2 * Math.round(raw / (Math.PI * 2));
      this.targetYaw -= wrap;
      this.yaw -= wrap;
      this.targetYaw = THREE.MathUtils.clamp(
        this.targetYaw,
        this._hangCenterYaw - this.hangYawLimit,
        this._hangCenterYaw + this.hangYawLimit
      );
      this.targetPitch = THREE.MathUtils.clamp(this.targetPitch, -0.3, 1.2);
    } else if (this._hangWasActive) {
      this._hangWasActive = false;
      this.targetPitch = this._hangSavedPitch;
    }
    const goal = hoop ? 1 : 0;
    const step = Math.min(1, dt * 8);
    this.hangBlend += (goal - this.hangBlend) * step;
    if (Math.abs(goal - this.hangBlend) < 0.002) this.hangBlend = goal;
  }

  update(targetPosition, dt) {
    if (!this.enabled) return;

    this._updateHangState(dt);

    const alpha = 1 - Math.exp(-this.damping * dt);
    this.yaw += (this.targetYaw - this.yaw) * alpha;
    this.pitch += (this.targetPitch - this.pitch) * alpha;

    let camX = targetPosition.x;
    let camY = targetPosition.y + this.eyeHeight;
    let camZ = targetPosition.z;
    if (this.hangBlend > 0) {
      const b = this.hangBlend;
      camX += (this._hangEye.x - camX) * b;
      camY += (this._hangEye.y - camY) * b;
      camZ += (this._hangEye.z - camZ) * b;
    }

    this.camera.position.set(camX, camY, camZ);

    const cosPitch = Math.cos(this.pitch);
    this.lookTarget.set(
      camX - Math.sin(this.yaw) * cosPitch,
      camY + Math.sin(this.pitch),
      camZ - Math.cos(this.yaw) * cosPitch
    );
    this.camera.lookAt(this.lookTarget);
    this.camera.updateMatrixWorld(true);
  }
}

/**
 * 上帝視角（微縮建築模型全景檢視鏡頭）：
 * - 左鍵/單指拖曳旋轉、右鍵/雙指平移、滾輪/雙指縮放
 * - 支援 WASD / 方向鍵水平平移視線焦點，方便細看各棟校舍
 */
export class GodEyeCamera {
  constructor(camera, domElement, options = {}) {
    this.camera = camera;
    this.controls = new OrbitControls(camera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = false;
    this.controls.minDistance = options.minDistance ?? 26;
    this.controls.maxDistance = options.maxDistance ?? 320;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.08;
    this.controls.minPolarAngle = 0.12;

    this.defaultTarget = new THREE.Vector3(0, 3, 0);
    this.defaultPosition = new THREE.Vector3(92, 128, 134);

    this.keys = new Set();
    this.enabled = options.enabled ?? false;
    this.controls.enabled = this.enabled;

    this._bindKeyboard();
    if (this.enabled) {
      this.reset();
    }
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
    });
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    this.controls.enabled = enabled;
    if (enabled) {
      this.reset();
    }
  }

  reset() {
    this.camera.position.copy(this.defaultPosition);
    this.controls.target.copy(this.defaultTarget);
    this.controls.update();
  }

  update(dt) {
    if (!this.enabled) return;

    // 支援 WASD / 方向鍵在水平面平移觀察焦點
    let moveForward = 0;
    let moveRight = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveForward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveForward -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;

    if (moveForward !== 0 || moveRight !== 0) {
      const forward = new THREE.Vector3();
      this.camera.getWorldDirection(forward);
      forward.y = 0;
      forward.normalize();

      const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
      const panSpeed = 72 * dt;
      const offset = new THREE.Vector3()
        .addScaledVector(forward, moveForward * panSpeed)
        .addScaledVector(right, moveRight * panSpeed);

      this.camera.position.add(offset);
      this.controls.target.add(offset);
      this.controls.target.x = THREE.MathUtils.clamp(this.controls.target.x, -90, 90);
      this.controls.target.z = THREE.MathUtils.clamp(this.controls.target.z, -105, 105);
    }

    this.controls.update();
  }
}

export class CameraOcclusionFader {
  constructor(camera, occludableMeshes = [], options = {}) {
    this.camera = camera;
    this.occludableMeshes = occludableMeshes;
    this.fadedOpacity = options.fadedOpacity ?? 0.28;
    this.targetHeight = options.targetHeight ?? 1.25;
    this.raycaster = new THREE.Raycaster();
    this.target = new THREE.Vector3();
    this.dir = new THREE.Vector3();
    this.fadedMeshes = new Set();
  }

  _getFadedMaterial(origMat) {
    const cloneOne = (m) => {
      const cloned = m.clone();
      cloned.transparent = true;
      cloned.opacity = Math.min(m.opacity ?? 1, this.fadedOpacity);
      cloned.depthWrite = false;
      cloned.needsUpdate = true;
      return cloned;
    };
    return Array.isArray(origMat) ? origMat.map(cloneOne) : cloneOne(origMat);
  }

  _fadeMesh(mesh) {
    if (!mesh.userData._origMat) {
      mesh.userData._origMat = mesh.material;
    }
    if (!mesh.userData._fadeMat) {
      mesh.userData._fadeMat = this._getFadedMaterial(mesh.userData._origMat);
    }
    mesh.material = mesh.userData._fadeMat;
  }

  _restoreMesh(mesh) {
    if (mesh.userData._origMat) {
      mesh.material = mesh.userData._origMat;
    }
  }

  update(viewMode, playerPosition, inCutscene = false) {
    const nextFaded = new Set();

    if (viewMode === 'thirdperson' && !inCutscene && this.occludableMeshes.length > 0) {
      this.target.set(
        playerPosition.x,
        playerPosition.y + this.targetHeight,
        playerPosition.z
      );
      this.dir.subVectors(this.target, this.camera.position);
      const dist = this.dir.length();

      if (dist > 0.5) {
        this.dir.divideScalar(dist);
        this.raycaster.set(this.camera.position, this.dir);
        this.raycaster.near = 0.2;
        this.raycaster.far = Math.max(0.25, dist - 0.35);

        const hits = this.raycaster.intersectObjects(this.occludableMeshes, false);
        for (const hit of hits) {
          if (hit.object && hit.object.visible) {
            nextFaded.add(hit.object);
          }
        }
      }
    }

    for (const mesh of this.fadedMeshes) {
      if (!nextFaded.has(mesh)) {
        this._restoreMesh(mesh);
      }
    }
    for (const mesh of nextFaded) {
      if (!this.fadedMeshes.has(mesh)) {
        this._fadeMesh(mesh);
      }
    }

    this.fadedMeshes = nextFaded;
  }
}
