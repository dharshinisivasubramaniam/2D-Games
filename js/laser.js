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
      const fxCfg = (config && config.EFFECTS) || {};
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

      this.effectsEnabled = fxCfg.ENABLED !== undefined ? Boolean(fxCfg.ENABLED) : true;
      this.pulseSpeed =
        typeof opts.pulseSpeed === 'number'
          ? opts.pulseSpeed
          : (typeof fxCfg.PULSE_SPEED === 'number' ? fxCfg.PULSE_SPEED : 220);
      this.pulseSpacing =
        typeof opts.pulseSpacing === 'number'
          ? opts.pulseSpacing
          : (typeof fxCfg.PULSE_SPACING === 'number' ? fxCfg.PULSE_SPACING : 140);
      this.pulseSize =
        typeof opts.pulseSize === 'number'
          ? opts.pulseSize
          : (typeof fxCfg.PULSE_SIZE === 'number' ? fxCfg.PULSE_SIZE : 12);
      this.glowStrength =
        typeof opts.glowStrength === 'number'
          ? opts.glowStrength
          : (typeof fxCfg.GLOW_STRENGTH === 'number' ? fxCfg.GLOW_STRENGTH : 1.0);

      this.totalDistance = 0;
      this.elapsedTime = 0;
      this.pulsePhase = 0;
      this.successBoost = 0;
      this._pulsePool = [];
      this._pulsesOut = [];
      this._pulseSprite = null;
      this._pulseSpriteChecked = false;

      if (opts.origin || opts.direction) {
        this.initialize(opts);
      }
    }

    ensurePulseSprite() {
      if (this._pulseSpriteChecked) return this._pulseSprite;
      this._pulseSpriteChecked = true;
      if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
        return null;
      }
      try {
        const size = 48;
        const half = size * 0.5;
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const sctx = c.getContext('2d');
        if (!sctx || typeof sctx.createRadialGradient !== 'function') return null;
        const grad = sctx.createRadialGradient(half, half, 0.5, half, half, half);
        grad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
        grad.addColorStop(0.28, 'rgba(186, 230, 253, 0.85)');
        grad.addColorStop(0.55, 'rgba(34, 211, 238, 0.42)');
        grad.addColorStop(1, 'rgba(34, 211, 238, 0)');
        sctx.fillStyle = grad;
        sctx.beginPath();
        sctx.arc(half, half, half, 0, Math.PI * 2);
        sctx.fill();
        this._pulseSprite = c;
      } catch (_) {
        this._pulseSprite = null;
      }
      return this._pulseSprite;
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
      this.elapsedTime = 0;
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

    getEnergyPulses(elapsedOverride) {
      const pulses = this._pulsesOut;
      pulses.length = 0;
      if (!this.active || !this.effectsEnabled || this.segments.length === 0 || this.totalDistance <= 1e-3) {
        return pulses;
      }

      const elapsed =
        typeof elapsedOverride === 'number' && Number.isFinite(elapsedOverride)
          ? Math.max(0, elapsedOverride)
          : this.elapsedTime;
      const spacing = Math.max(24, this.pulseSpacing || 140);
      const speed = Math.max(10, this.pulseSpeed || 220);
      const phaseOffset = (elapsed * speed) % spacing;

      let segIndex = 0;
      let segStartDist = 0;
      let count = 0;

      for (let d = phaseOffset; d <= this.totalDistance; d += spacing) {
        while (
          segIndex < this.segments.length - 1 &&
          d > segStartDist + (this.segments[segIndex].length || 0)
        ) {
          segStartDist += this.segments[segIndex].length || 0;
          segIndex += 1;
        }

        const seg = this.segments[segIndex];
        if (!seg || !(seg.length > 1e-6)) continue;

        const localDist = Math.max(0, Math.min(seg.length, d - segStartDist));
        const dx = seg.endX - seg.startX;
        const dy = seg.endY - seg.startY;
        const dirLen = Math.hypot(dx, dy) || 1;
        const dirX = dx / dirLen;
        const dirY = dy / dirLen;
        const t = localDist / seg.length;
        const edgeFade = Math.min(1, Math.min(localDist, seg.length - localDist) / 14 + 0.35);

        let slot = this._pulsePool[count];
        if (!slot) {
          slot = { x: 0, y: 0, dirX: 1, dirY: 0, segmentIndex: 0, distanceAlongBeam: 0, t: 0, intensity: 1 };
          this._pulsePool[count] = slot;
        }
        slot.x = seg.startX + dirX * localDist;
        slot.y = seg.startY + dirY * localDist;
        slot.dirX = dirX;
        slot.dirY = dirY;
        slot.segmentIndex = segIndex;
        slot.distanceAlongBeam = d;
        slot.t = t;
        slot.intensity = Math.max(0.35, Math.min(1, edgeFade));

        pulses.push(slot);
        count += 1;
      }

      return pulses;
    }

    update(deltaTime) {
      if (!(typeof deltaTime === 'number' && Number.isFinite(deltaTime) && deltaTime > 0)) {
        return;
      }
      this.elapsedTime += deltaTime;
      this.pulsePhase += deltaTime * 5.2;
    }

    render(ctx) {
      if (!ctx || !this.active || this.segments.length === 0) return;

      const pulse = 0.9 + 0.1 * Math.sin(this.pulsePhase);
      const boost = this.successBoost || 0;
      const gStrength = this.glowStrength;
      const firstSeg = this.segments[0];
      const lastSeg = this.segments[this.segments.length - 1];

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Build continuous path from traced segments
      ctx.beginPath();
      ctx.moveTo(firstSeg.startX, firstSeg.startY);
      for (let i = 0; i < this.segments.length; i++) {
        ctx.lineTo(this.segments[i].endX, this.segments[i].endY);
      }

      // Layer A: Soft additive atmospheric aura + outer violet harmonic bloom
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = `rgba(139, 92, 246, ${(Math.min(0.22, (0.065 + 0.08 * boost) * gStrength)).toFixed(3)})`;
      ctx.lineWidth = this.glowWidth * (2.15 + 0.65 * boost) * Math.max(0.6, gStrength);
      ctx.stroke();

      ctx.strokeStyle = `rgba(56, 189, 248, ${(Math.min(0.48, (0.16 + 0.18 * boost) * gStrength)).toFixed(3)})`;
      ctx.lineWidth = this.glowWidth * (1.55 + 0.5 * boost) * Math.max(0.6, gStrength);
      ctx.stroke();

      // Layer B: Controlled cyan halo with restrained shadow blur
      ctx.shadowColor = 'rgba(34, 211, 238, 0.72)';
      ctx.shadowBlur = Math.min(16, (7 + 6 * boost) * gStrength);
      ctx.strokeStyle = `rgba(34, 211, 238, ${(Math.min(0.9, (0.4 + 0.34 * boost) * gStrength)).toFixed(3)})`;
      ctx.lineWidth = this.glowWidth * (pulse + 0.42 * boost);
      ctx.stroke();
      ctx.restore();

      // Layer C: Crisp central core with subtle beam-axis luminance gradient
      const coreGrad = ctx.createLinearGradient(
        firstSeg.startX,
        firstSeg.startY,
        lastSeg.endX,
        lastSeg.endY
      );
      coreGrad.addColorStop(0, boost > 0.2 ? '#ffffff' : '#ecfeff');
      coreGrad.addColorStop(0.5, '#e0faff');
      coreGrad.addColorStop(1, boost > 0.2 ? '#ffffff' : '#bae6fd');
      ctx.strokeStyle = coreGrad;
      ctx.lineWidth = this.coreWidth + 1.1 * boost;
      ctx.stroke();

      // Layer D: Animated energy pulses travelling cleanly along each segment
      if (this.effectsEnabled) {
        this.renderEnergyPulses(ctx, boost);
      }

      // Smooth luminous emitter origin & final endpoint caps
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

    renderEnergyPulses(ctx, boost) {
      const pulses = this.getEnergyPulses();
      if (pulses.length === 0) return;

      const pSize = Math.max(6, this.pulseSize || 12);
      const sprite = this.ensurePulseSprite();
      const canBlitSprite = Boolean(sprite && typeof ctx.drawImage === 'function');
      const auraR = pSize * 0.95;
      const halfLen = pSize * 0.68;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      for (let i = 0; i < pulses.length; i++) {
        const pt = pulses[i];
        const alpha = (0.55 + 0.25 * (boost || 0)) * pt.intensity;

        if (canBlitSprite) {
          ctx.globalAlpha = Math.min(0.95, alpha);
          ctx.drawImage(sprite, pt.x - auraR, pt.y - auraR, auraR * 2, auraR * 2);
        } else {
          const grad = ctx.createRadialGradient(pt.x, pt.y, 0.5, pt.x, pt.y, auraR);
          grad.addColorStop(0, `rgba(255, 255, 255, ${Math.min(0.95, alpha * 1.25).toFixed(3)})`);
          grad.addColorStop(0.35, `rgba(34, 211, 238, ${alpha.toFixed(3)})`);
          grad.addColorStop(1, 'rgba(34, 211, 238, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, auraR, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Single batched path for crisp directional filament streaks
      ctx.globalAlpha = 0.86;
      ctx.strokeStyle = '#e0faff';
      ctx.lineWidth = this.coreWidth * 1.35;
      ctx.beginPath();
      for (let i = 0; i < pulses.length; i++) {
        const pt = pulses[i];
        ctx.moveTo(pt.x - pt.dirX * halfLen, pt.y - pt.dirY * halfLen);
        ctx.lineTo(pt.x + pt.dirX * halfLen, pt.y + pt.dirY * halfLen);
      }
      ctx.stroke();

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

      // Small luminous spark ticks & diagonal caustic glint along surface normal & tangent
      if (normal) {
        const tx = -normal.y;
        const ty = normal.x;
        const len = 5.5 + 1.6 * Math.sin(this.pulsePhase * 1.4);

        ctx.strokeStyle = 'rgba(224, 250, 255, 0.9)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(x - tx * len, y - ty * len);
        ctx.lineTo(x + tx * len, y + ty * len);
        ctx.moveTo(x, y);
        ctx.lineTo(x + normal.x * (len * 0.95), y + normal.y * (len * 0.95));
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(x, y, 1.8 * pulse, 0, Math.PI * 2);
        ctx.fill();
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
