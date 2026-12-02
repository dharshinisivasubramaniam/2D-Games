/**
 * Laser Viaduct — Continuous Laser Propagation & Reflection Physics
 * Phase 4: Ray-vs-OBB bumper intersection, vector reflection (R = D - 2(D·N)N),
 * configurable limits, and layered laser rendering.
 */
(function (global) {
  'use strict';

  const DEFAULT_EPSILON = 0.05;

  function normalizeVector(x, y) {
    const len = Math.hypot(x, y);
    if (len <= 1e-12) {
      return { x: 1, y: 0 };
    }
    return { x: x / len, y: y / len };
  }

  function reflectVector(dx, dy, nx, ny) {
    const d = normalizeVector(dx, dy);
    const n = normalizeVector(nx, ny);
    const dot = d.x * n.x + d.y * n.y;
    const rx = d.x - 2 * dot * n.x;
    const ry = d.y - 2 * dot * n.y;
    return normalizeVector(rx, ry);
  }

  /**
   * Ray vs Oriented Bounding Box (rotated Bumper) intersection using the slab method.
   * Returns nearest valid entry intersection strictly beyond `epsilon`, or null.
   */
  function intersectRayOBB(originX, originY, dirX, dirY, bumper, epsilon) {
    if (!bumper || !bumper.position) return null;

    const eps = typeof epsilon === 'number' ? epsilon : DEFAULT_EPSILON;
    const cx = bumper.position.x;
    const cy = bumper.position.y;
    const halfW = (bumper.width || 0) * 0.5;
    const halfH = (bumper.height || 0) * 0.5;

    if (halfW <= 0 || halfH <= 0) return null;

    const rad = ((bumper.rotation || 0) * Math.PI) / 180;
    const ux = Math.cos(rad);
    const uy = Math.sin(rad);
    const vx = -uy;
    const vy = ux;

    const relX = originX - cx;
    const relY = originY - cy;

    // Transform origin and direction into bumper-local coordinates
    const lox = relX * ux + relY * uy;
    const loy = relX * vx + relY * vy;
    const ldx = dirX * ux + dirY * uy;
    const ldy = dirX * vx + dirY * vy;

    let tMinX = -Infinity;
    let tMaxX = Infinity;
    let signX = 0;

    if (Math.abs(ldx) < 1e-9) {
      if (lox < -halfW || lox > halfW) return null;
    } else {
      const invX = 1 / ldx;
      const t1 = (-halfW - lox) * invX;
      const t2 = (halfW - lox) * invX;
      if (t1 <= t2) {
        tMinX = t1;
        tMaxX = t2;
        signX = -1;
      } else {
        tMinX = t2;
        tMaxX = t1;
        signX = 1;
      }
    }

    let tMinY = -Infinity;
    let tMaxY = Infinity;
    let signY = 0;

    if (Math.abs(ldy) < 1e-9) {
      if (loy < -halfH || loy > halfH) return null;
    } else {
      const invY = 1 / ldy;
      const t1 = (-halfH - loy) * invY;
      const t2 = (halfH - loy) * invY;
      if (t1 <= t2) {
        tMinY = t1;
        tMaxY = t2;
        signY = -1;
      } else {
        tMinY = t2;
        tMaxY = t1;
        signY = 1;
      }
    }

    const tEnter = Math.max(tMinX, tMinY);
    const tExit = Math.min(tMaxX, tMaxY);

    if (tExit < tEnter || tEnter <= eps) {
      return null;
    }

    // Determine collided local face normal (prefer long Y-face on exact corner tie)
    let lnx = 0;
    let lny = 0;
    if (tMinX > tMinY + 1e-7) {
      lnx = signX;
    } else {
      lny = signY;
    }

    // Transform local normal back to world space
    const worldNormal = normalizeVector(lnx * ux + lny * vx, lnx * uy + lny * vy);

    // Ensure ray strikes the outward face (approaching the surface)
    const dotDN = dirX * worldNormal.x + dirY * worldNormal.y;
    if (dotDN >= 0) {
      return null;
    }

    return {
      distance: tEnter,
      point: {
        x: originX + dirX * tEnter,
        y: originY + dirY * tEnter,
      },
      normal: worldNormal,
      bumper,
    };
  }

  /**
   * Computes forward exit distance from an interior point to an axis-aligned rectangle.
   */
  function intersectRayBounds(originX, originY, dirX, dirY, bounds, epsilon) {
    if (!bounds) return Infinity;

    const eps = typeof epsilon === 'number' ? epsilon : DEFAULT_EPSILON;
    let tExit = Infinity;

    if (Math.abs(dirX) > 1e-9) {
      const tx = dirX > 0 ? (bounds.maxX - originX) / dirX : (bounds.minX - originX) / dirX;
      if (tx > eps && tx < tExit) {
        tExit = tx;
      }
    }

    if (Math.abs(dirY) > 1e-9) {
      const ty = dirY > 0 ? (bounds.maxY - originY) / dirY : (bounds.minY - originY) / dirY;
      if (ty > eps && ty < tExit) {
        tExit = ty;
      }
    }

    return tExit;
  }

  class LaserBeam {
    constructor(config, options) {
      const laserCfg = (config && config.LASER) || {};
      const opts = options || {};

      this.config = config || null;
      this.origin = { x: 0, y: 0 };
      this.direction = { x: 1, y: 0 };
      this.color = opts.color || laserCfg.DEFAULT_COLOR || '#22d3ee';
      this.active = opts.active !== undefined ? Boolean(opts.active) : true;
      this.segments = [];

      this.maxBounces =
        typeof opts.maxBounces === 'number' ? opts.maxBounces : (laserCfg.MAX_BOUNCES || 16);
      this.maxDistance =
        typeof opts.maxDistance === 'number' ? opts.maxDistance : (laserCfg.MAX_DISTANCE || 4000);
      this.maxSegments =
        typeof opts.maxSegments === 'number' ? opts.maxSegments : (laserCfg.MAX_SEGMENTS || 17);
      this.epsilon =
        typeof opts.epsilon === 'number' ? opts.epsilon : (laserCfg.RAY_EPSILON || DEFAULT_EPSILON);
      this.coreWidth = laserCfg.CORE_WIDTH || 2.5;
      this.glowWidth = laserCfg.GLOW_WIDTH || 9;

      this.totalDistance = 0;
      this.pulsePhase = 0;
      this.successBoost = 0;

      if (opts.origin || opts.direction) {
        this.initialize(opts);
      }
    }

    initialize(options) {
      const opts = options || {};
      if (opts.origin) {
        this.origin.x = opts.origin.x || 0;
        this.origin.y = opts.origin.y || 0;
      }
      if (opts.direction) {
        const norm = normalizeVector(opts.direction.x, opts.direction.y);
        this.direction.x = norm.x;
        this.direction.y = norm.y;
      }
      if (opts.color) {
        this.color = opts.color;
      }
      if (opts.active !== undefined) {
        this.active = Boolean(opts.active);
      }
      if (typeof opts.maxBounces === 'number') {
        this.maxBounces = opts.maxBounces;
      }
      if (typeof opts.maxDistance === 'number') {
        this.maxDistance = opts.maxDistance;
      }
      if (typeof opts.maxSegments === 'number') {
        this.maxSegments = opts.maxSegments;
      }
      this.segments.length = 0;
      this.totalDistance = 0;
    }

    reset() {
      this.segments.length = 0;
      this.totalDistance = 0;
      this.pulsePhase = 0;
      this.successBoost = 0;
    }

    setSuccessBoost(amount) {
      if (typeof amount === 'number' && Number.isFinite(amount)) {
        this.successBoost = Math.max(0, Math.min(1, amount));
      }
    }

    trace(bumpers, bounds) {
      this.segments.length = 0;
      this.totalDistance = 0;

      if (!this.active || this.maxDistance <= 0 || this.maxSegments <= 0) {
        return this.segments;
      }

      const bumperList = Array.isArray(bumpers) ? bumpers : [];
      let curX = this.origin.x;
      let curY = this.origin.y;
      let curDir = normalizeVector(this.direction.x, this.direction.y);
      let remainingDistance = this.maxDistance;
      let bounces = 0;

      while (
        this.segments.length < this.maxSegments &&
        remainingDistance > this.epsilon
      ) {
        let nearestHit = null;
        let nearestDist = remainingDistance;

        for (let i = 0; i < bumperList.length; i++) {
          const hit = intersectRayOBB(
            curX,
            curY,
            curDir.x,
            curDir.y,
            bumperList[i],
            this.epsilon
          );
          if (hit && hit.distance <= nearestDist) {
            nearestDist = hit.distance;
            nearestHit = hit;
          }
        }

        const boundDist = intersectRayBounds(
          curX,
          curY,
          curDir.x,
          curDir.y,
          bounds,
          this.epsilon
        );

        if (nearestHit && nearestHit.distance <= boundDist) {
          this.segments.push({
            startX: curX,
            startY: curY,
            endX: nearestHit.point.x,
            endY: nearestHit.point.y,
            length: nearestHit.distance,
            reflected: true,
            hitPoint: nearestHit.point,
            hitNormal: nearestHit.normal,
            hitBumper: nearestHit.bumper,
          });

          this.totalDistance += nearestHit.distance;
          remainingDistance -= nearestHit.distance;

          if (
            bounces >= this.maxBounces ||
            this.segments.length >= this.maxSegments ||
            remainingDistance <= this.epsilon
          ) {
            break;
          }

          const reflected = reflectVector(
            curDir.x,
            curDir.y,
            nearestHit.normal.x,
            nearestHit.normal.y
          );

          // Advance slightly along the reflected ray to prevent self-intersection
          curX = nearestHit.point.x + reflected.x * this.epsilon;
          curY = nearestHit.point.y + reflected.y * this.epsilon;
          curDir = reflected;
          bounces += 1;
        } else {
          const finalDist = Math.min(remainingDistance, boundDist);
          if (finalDist <= this.epsilon || !Number.isFinite(finalDist)) {
            break;
          }

          this.segments.push({
            startX: curX,
            startY: curY,
            endX: curX + curDir.x * finalDist,
            endY: curY + curDir.y * finalDist,
            length: finalDist,
            reflected: false,
            hitPoint: null,
            hitNormal: null,
            hitBumper: null,
          });

          this.totalDistance += finalDist;
          break;
        }
      }

      return this.segments;
    }

    update(deltaTime) {
      this.pulsePhase += deltaTime * 5.2;
    }

    render(ctx) {
      if (!ctx || !this.active || this.segments.length === 0) return;

      const pulse = 0.88 + 0.12 * Math.sin(this.pulsePhase);
      const boost = this.successBoost || 0;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Build continuous path from traced segments
      ctx.beginPath();
      ctx.moveTo(this.segments[0].startX, this.segments[0].startY);
      for (let i = 0; i < this.segments.length; i++) {
        ctx.lineTo(this.segments[i].endX, this.segments[i].endY);
      }

      // Soft outer neon-blue aura (brightens cleanly during completion sequence)
      ctx.strokeStyle = `rgba(56, 189, 248, ${(0.16 + 0.18 * boost).toFixed(3)})`;
      ctx.lineWidth = this.glowWidth * (1.45 + 0.5 * boost);
      ctx.stroke();

      // Inner cyan glow halo
      ctx.strokeStyle = `rgba(34, 211, 238, ${(0.38 + 0.34 * boost).toFixed(3)})`;
      ctx.lineWidth = this.glowWidth * (pulse + 0.45 * boost);
      ctx.stroke();

      // Crisp bright cyan/white beam core
      ctx.strokeStyle = boost > 0.2 ? '#ffffff' : '#e0faff';
      ctx.lineWidth = this.coreWidth + 1.1 * boost;
      ctx.stroke();

      // Smooth luminous emitter origin & final endpoint caps
      const firstSeg = this.segments[0];
      const lastSeg = this.segments[this.segments.length - 1];
      this.drawEndpointFlare(ctx, firstSeg.startX, firstSeg.startY, 4.5 + 1.5 * boost, pulse);
      this.drawEndpointFlare(ctx, lastSeg.endX, lastSeg.endY, 5 + 1.5 * boost, pulse);

      // Luminous reflection sparks at each bounce point
      for (let i = 0; i < this.segments.length; i++) {
        const seg = this.segments[i];
        if (seg.reflected && seg.hitPoint) {
          this.drawReflectionSpark(ctx, seg.hitPoint.x, seg.hitPoint.y, seg.hitNormal, pulse);
        }
      }

      ctx.restore();
    }

    drawEndpointFlare(ctx, x, y, radius, pulse) {
      ctx.fillStyle = `rgba(34, 211, 238, ${0.42 * pulse})`;
      ctx.beginPath();
      ctx.arc(x, y, radius * 1.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#e0faff';
      ctx.beginPath();
      ctx.arc(x, y, radius * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }

    drawReflectionSpark(ctx, x, y, normal, pulse) {
      const sparkR = 8.5 * pulse;
      const grad = ctx.createRadialGradient(x, y, 0.5, x, y, sparkR);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
      grad.addColorStop(0.35, 'rgba(34, 211, 238, 0.72)');
      grad.addColorStop(1, 'rgba(34, 211, 238, 0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, sparkR, 0, Math.PI * 2);
      ctx.fill();

      // Small luminous spark ticks along surface normal & tangent
      if (normal) {
        const tx = -normal.y;
        const ty = normal.x;
        const len = 5 + 1.5 * Math.sin(this.pulsePhase * 1.4);

        ctx.strokeStyle = 'rgba(224, 250, 255, 0.85)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(x - tx * len, y - ty * len);
        ctx.lineTo(x + tx * len, y + ty * len);
        ctx.moveTo(x, y);
        ctx.lineTo(x + normal.x * (len * 0.9), y + normal.y * (len * 0.9));
        ctx.stroke();
      }
    }
  }

  const exportsObj = {
    LaserBeam,
    normalizeVector,
    reflectVector,
    intersectRayOBB,
    intersectRayBounds,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  }

  if (global) {
    global.LaserViaduct = global.LaserViaduct || {};
    global.LaserViaduct.LaserBeam = LaserBeam;
    global.LaserViaduct.LaserMath = exportsObj;
  }
})(typeof window !== 'undefined' ? window : globalThis);
