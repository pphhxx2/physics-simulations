import * as THREE from 'three';

/**
 * 校園碰撞系統（AABB + 支援旋轉量體/斜向圍牆的 2D 碰撞盒）：
 * - 依建築物、圍牆、立柱自動生成碰撞箱
 * - 支援未來 GLB 模型透過 Box3 自動生成 AABB
 * - 角色碰觸牆面時平滑沿切線滑動、不穿牆
 */
/** 自動踏上的小階高、與角色頭頂淨空（用來忽略頭頂上方的樓層懸挑） */
export const STEP_HEIGHT = 0.35;
export const HEAD_CLEARANCE = 1.6;

/**
 * 沒有明確高度的碰撞箱，依名稱粗估 { top, stand }：
 * top 為頂面高度；stand=true 表示頂面可站立（屋頂／矮台），false 只擋路（樹、柱子等）。
 * 建築由 campus-builder 傳入實際屋頂高度。
 */
function guessFromLabel(label = '') {
  if (!label) return { top: undefined, stand: false };
  if (label.includes('圍牆')) return { top: 2.11, stand: true }; // 磚牆 1.82 + 壓頂
  if (label.includes('樹') || label.includes('棕櫚')) return { top: 7, stand: false };
  if (label.includes('光電球場鋼柱')) return { top: 10, stand: false };
  if (label.includes('籃球架柱')) return { top: 3.8, stand: false };
  if (label.includes('球籃')) return { top: 1.2, stand: true };
  if (label.includes('望遠鏡')) return { top: 2.6, stand: false };
  if (label.includes('草坪花台')) return { top: 0.55, stand: true };
  if (label.includes('湧泉牆')) return { top: 2.4, stand: false };
  if (label.includes('石桌椅')) return { top: 0.75, stand: true };
  if (label.includes('景觀石')) return { top: 1.7, stand: false };
  if (label.includes('機車棚立柱')) return { top: 3.2, stand: false };
  if (label.includes('川廊柱')) return { top: 4.2, stand: false };
  return { top: undefined, stand: false };
}

export class CollisionWorld {
  constructor() {
    this.aabbs = [];
    this.obbs = [];
  }

  clear() {
    this.aabbs.length = 0;
    this.obbs.length = 0;
  }

  _meta(label, top, bottom, stand) {
    const g = guessFromLabel(label);
    const t = top ?? g.top;
    // 沒有指定 stand 時：傳入明確高度視為不可站（保守），僅標籤推測值依表格決定
    const st = stand ?? (top === undefined ? g.stand : false);
    return { top: t, bottom, stand: Boolean(st) && t !== undefined };
  }

  addAABB(minX, maxX, minZ, maxZ, label = '', top = undefined, bottom = undefined, stand = undefined) {
    this.aabbs.push({ minX, maxX, minZ, maxZ, label, ...this._meta(label, top, bottom, stand) });
  }

  /**
   * 依中心點、寬深與 Y 軸旋轉角建立碰撞箱
   * 無旋轉時產生標準 AABB；有旋轉角時自動以局部座標 OBB 貼合斜邊
   */
  addBox(centerX, centerZ, width, depth, rotationY = 0, label = '', top = undefined, bottom = undefined, stand = undefined) {
    const halfW = width / 2;
    const halfD = depth / 2;
    if (Math.abs(rotationY) < 1e-4) {
      this.addAABB(
        centerX - halfW,
        centerX + halfW,
        centerZ - halfD,
        centerZ + halfD,
        label,
        top,
        bottom,
        stand
      );
      return;
    }

    this.obbs.push({
      cx: centerX,
      cz: centerZ,
      halfW,
      halfD,
      cos: Math.cos(rotationY),
      sin: Math.sin(rotationY),
      label,
      ...this._meta(label, top, bottom, stand),
    });
  }

  /**
   * 依線段起訖點建立圍牆碰撞箱
   */
  addSegmentWall(x1, z1, x2, z2, thickness = 0.65, label = '校園圍牆') {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const length = Math.hypot(dx, dz);
    if (length < 0.01) return;

    const cx = (x1 + x2) / 2;
    const cz = (z1 + z2) / 2;
    const angle = Math.atan2(-dz, dx);
    this.addBox(cx, cz, length, thickness, angle, label);
  }

  /**
   * 依 Three.js Object3D（含未來 Blender .glb 模型）自動產生 AABB
   */
  addFromObject3D(object3D, label = '') {
    const box = new THREE.Box3().setFromObject(object3D);
    if (box.isEmpty()) return;
    this.addAABB(box.min.x, box.max.x, box.min.z, box.max.z, label, box.max.y, undefined, true);
  }

  /**
   * 可站立的變高頂面（例如山牆斜屋頂）：腳底高度由 heightFn(x, z) 決定。
   * top 為最高點（供飛越判斷的上限），bottom 為實體底部（其下可穿過）。
   */
  addHeightField(minX, maxX, minZ, maxZ, heightFn, label = '', top = undefined, bottom = undefined, stand = true) {
    let peak = top;
    if (peak === undefined && typeof heightFn === 'function') {
      peak = Math.max(
        heightFn(minX, minZ) ?? 0,
        heightFn((minX + maxX) / 2, (minZ + maxZ) / 2) ?? 0,
        heightFn(maxX, maxZ) ?? 0
      );
    }
    this.aabbs.push({
      minX,
      maxX,
      minZ,
      maxZ,
      label,
      top: peak,
      bottom,
      stand: Boolean(stand),
      heightFn,
    });
  }

  getColliderCount() {
    return this.aabbs.length + this.obbs.length;
  }

  /**
   * 這個碰撞箱對腳底高度 feetY 是否不構成水平阻擋：
   * - 腳已在頂面之上（飛越）或可站立頂面在一步高度內（踏上去）
   * - 碰撞箱底部在頭頂之上（樓層懸挑下方可走過）
   */
  _surfaceAt(b, x, z) {
    if (b.heightFn && x != null && z != null) {
      const h = b.heightFn(x, z);
      if (h != null) return h;
    }
    return b.top;
  }

  _passable(b, feetY, x, z) {
    const surface = this._surfaceAt(b, x, z);
    if (surface !== undefined && surface !== null) {
      if (feetY >= surface) return true;
      if (b.stand && feetY + STEP_HEIGHT >= surface) return true;
    }
    if (b.bottom !== undefined && feetY + HEAD_CLEARANCE <= b.bottom) return true;
    return false;
  }

  /**
   * 取得 (x, z) 下方可站立的最高地面：頂面 ≤ maxTop 且腳下範圍包含該點；沒有則為地面 0。
   * maxTop 通常是「腳底高度 + 一步高度」，下落時用上一幀的腳底高度避免高速穿透。
   */
  groundHeight(x, z, maxTop) {
    let h = 0;
    const consider = (b, inside) => {
      if (!b.stand || !inside) return;
      const s = this._surfaceAt(b, x, z);
      if (s == null || s > maxTop || s <= h) return;
      h = s;
    };
    const aabbs = this.aabbs;
    for (let i = 0; i < aabbs.length; i++) {
      const b = aabbs[i];
      consider(b, x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ);
    }
    const obbs = this.obbs;
    for (let i = 0; i < obbs.length; i++) {
      const o = obbs[i];
      const relX = x - o.cx;
      const relZ = z - o.cz;
      const lx = relX * o.cos - relZ * o.sin;
      const lz = relX * o.sin + relZ * o.cos;
      consider(o, lx >= -o.halfW && lx <= o.halfW && lz >= -o.halfD && lz <= o.halfD);
    }
    return h;
  }

  /**
   * 以圓形角色半徑解析與所有 AABB / OBB 的碰撞，推離最近點實現平滑滑牆
   */
  resolve(position, radius, feetY = 0) {
    const iterations = 3;
    for (let iter = 0; iter < iterations; iter++) {
      // 1. 解析標準 AABB
      for (let i = 0; i < this.aabbs.length; i++) {
        const b = this.aabbs[i];
        if (this._passable(b, feetY, position.x, position.z)) continue;
        const closestX = Math.max(b.minX, Math.min(position.x, b.maxX));
        const closestZ = Math.max(b.minZ, Math.min(position.z, b.maxZ));

        const dx = position.x - closestX;
        const dz = position.z - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq >= radius * radius) continue;

        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          position.x += (dx / dist) * push;
          position.z += (dz / dist) * push;
        } else {
          // 圓心剛好落入矩形內部：往最近邊界推出
          const leftPen = position.x - b.minX;
          const rightPen = b.maxX - position.x;
          const topPen = position.z - b.minZ;
          const bottomPen = b.maxZ - position.z;
          const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);

          if (minPen === leftPen) position.x = b.minX - radius;
          else if (minPen === rightPen) position.x = b.maxX + radius;
          else if (minPen === topPen) position.z = b.minZ - radius;
          else position.z = b.maxZ + radius;
        }
      }

      // 2. 解析旋轉矩形 OBB
      for (let i = 0; i < this.obbs.length; i++) {
        const o = this.obbs[i];
        if (this._passable(o, feetY, position.x, position.z)) continue;
        const relX = position.x - o.cx;
        const relZ = position.z - o.cz;

        // 轉到 OBB 局部座標
        const lx = relX * o.cos - relZ * o.sin;
        const lz = relX * o.sin + relZ * o.cos;

        const closestX = Math.max(-o.halfW, Math.min(lx, o.halfW));
        const closestZ = Math.max(-o.halfD, Math.min(lz, o.halfD));

        const dx = lx - closestX;
        const dz = lz - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq >= radius * radius) continue;

        let pushLx = 0;
        let pushLz = 0;
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          pushLx = (dx / dist) * push;
          pushLz = (dz / dist) * push;
        } else {
          const leftPen = lx + o.halfW;
          const rightPen = o.halfW - lx;
          const topPen = lz + o.halfD;
          const bottomPen = o.halfD - lz;
          const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);

          if (minPen === leftPen) pushLx = -(leftPen + radius);
          else if (minPen === rightPen) pushLx = rightPen + radius;
          else if (minPen === topPen) pushLz = -(topPen + radius);
          else pushLz = bottomPen + radius;
        }

        // 推離向量轉回世界座標
        position.x += pushLx * o.cos + pushLz * o.sin;
        position.z += -pushLx * o.sin + pushLz * o.cos;
      }
    }
  }

  /**
   * 球體是否與碰撞箱在高度上重疊（不使用角色的頭頂淨空）。
   * 球底高於頂面則飛越；球頂低於底部則從下方穿過。
   */
  _verticallyHits(b, x, y, z, radius) {
    const top = this._surfaceAt(b, x, z);
    const bottom = b.bottom;
    const ballMin = y - radius;
    const ballMax = y + radius;
    if (top !== undefined && top !== null && ballMin >= top - 1e-4) return false;
    if (bottom !== undefined && bottom !== null && ballMax <= bottom + 1e-4) return false;
    return true;
  }

  /**
   * 以水平圓形對所有碰撞箱做推離，並依法線反射速度。
   * position: {x,z}，velocity: {x,z}（會就地修改）。
   * ballY 用於判斷球是否從上方飛越矮牆／從懸挑下方穿過。
   * 回傳是否發生反彈（不含僅推離、幾乎靜止時的「貼牆停住」）。
   */
  bounceCircle(position, velocity, radius, ballY, options = {}) {
    const restitution = options.restitution ?? 0.55;
    const frictionKeep = options.frictionKeep ?? 0.65; // 切向速度保留比例
    const restSpeed = options.restSpeed ?? 0.45;
    const skin = 0.012;
    let bounced = false;

    for (let iter = 0; iter < 3; iter++) {
      let bestNx = 0;
      let bestNz = 0;
      let bestDepth = 0;

      const aabbs = this.aabbs;
      for (let i = 0; i < aabbs.length; i++) {
        const b = aabbs[i];
        if (!this._verticallyHits(b, position.x, ballY, position.z, radius)) continue;
        const closestX = Math.max(b.minX, Math.min(position.x, b.maxX));
        const closestZ = Math.max(b.minZ, Math.min(position.z, b.maxZ));
        const dx = position.x - closestX;
        const dz = position.z - closestZ;
        const distSq = dx * dx + dz * dz;
        if (distSq >= radius * radius) continue;

        let nx;
        let nz;
        let depth;
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          depth = radius - dist;
          nx = dx / dist;
          nz = dz / dist;
        } else {
          const leftPen = position.x - b.minX;
          const rightPen = b.maxX - position.x;
          const topPen = position.z - b.minZ;
          const bottomPen = b.maxZ - position.z;
          const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
          if (minPen === leftPen) {
            nx = -1;
            nz = 0;
            depth = leftPen + radius;
          } else if (minPen === rightPen) {
            nx = 1;
            nz = 0;
            depth = rightPen + radius;
          } else if (minPen === topPen) {
            nx = 0;
            nz = -1;
            depth = topPen + radius;
          } else {
            nx = 0;
            nz = 1;
            depth = bottomPen + radius;
          }
        }
        if (depth > bestDepth) {
          bestDepth = depth;
          bestNx = nx;
          bestNz = nz;
        }
      }

      const obbs = this.obbs;
      for (let i = 0; i < obbs.length; i++) {
        const o = obbs[i];
        if (!this._verticallyHits(o, position.x, ballY, position.z, radius)) continue;
        const relX = position.x - o.cx;
        const relZ = position.z - o.cz;
        const lx = relX * o.cos - relZ * o.sin;
        const lz = relX * o.sin + relZ * o.cos;
        const closestX = Math.max(-o.halfW, Math.min(lx, o.halfW));
        const closestZ = Math.max(-o.halfD, Math.min(lz, o.halfD));
        const dx = lx - closestX;
        const dz = lz - closestZ;
        const distSq = dx * dx + dz * dz;
        if (distSq >= radius * radius) continue;

        let pushLx;
        let pushLz;
        let depth;
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          depth = radius - dist;
          pushLx = (dx / dist) * depth;
          pushLz = (dz / dist) * depth;
        } else {
          const leftPen = lx + o.halfW;
          const rightPen = o.halfW - lx;
          const topPen = lz + o.halfD;
          const bottomPen = o.halfD - lz;
          const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);
          if (minPen === leftPen) {
            pushLx = -(leftPen + radius);
            pushLz = 0;
            depth = leftPen + radius;
          } else if (minPen === rightPen) {
            pushLx = rightPen + radius;
            pushLz = 0;
            depth = rightPen + radius;
          } else if (minPen === topPen) {
            pushLx = 0;
            pushLz = -(topPen + radius);
            depth = topPen + radius;
          } else {
            pushLx = 0;
            pushLz = bottomPen + radius;
            depth = bottomPen + radius;
          }
        }
        if (depth > bestDepth) {
          bestDepth = depth;
          const wx = pushLx * o.cos + pushLz * o.sin;
          const wz = -pushLx * o.sin + pushLz * o.cos;
          const len = Math.hypot(wx, wz) || 1;
          bestNx = wx / len;
          bestNz = wz / len;
        }
      }

      if (bestDepth <= 0) break;

      position.x += bestNx * (bestDepth + skin);
      position.z += bestNz * (bestDepth + skin);

      const vn = velocity.x * bestNx + velocity.z * bestNz;
      if (vn >= 0) continue; // 已朝外或沿牆滑，只推離不反射

      const speed = Math.hypot(velocity.x, velocity.z);
      if (speed < restSpeed && -vn < restSpeed) {
        // 幾乎靜止地貼著牆：消去法線分量，避免來回抖動
        velocity.x -= vn * bestNx;
        velocity.z -= vn * bestNz;
        continue;
      }

      const tx = velocity.x - vn * bestNx;
      const tz = velocity.z - vn * bestNz;
      velocity.x = tx * frictionKeep - vn * restitution * bestNx;
      velocity.z = tz * frictionKeep - vn * restitution * bestNz;
      bounced = true;
    }

    return bounced;
  }
}
