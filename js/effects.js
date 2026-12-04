/**
 * Laser Viaduct — Lightweight Visual Effects Manager
 * Phase 12: Reflection impact sparks, energy rings, directional flashes,
 * emitter nozzle bursts, bounded particle lifetime, pause/resume & clean reset.
 */
(function (global) {
  'use strict';

  class EffectsManager {
    constructor(config) {
      const fxCfg = (config && config.EFFECTS) || {};
      this.config = config || null;
      this.enabled = fxCfg.ENABLED !== undefined ? Boolean(fxCfg.ENABLED) : true;
      this.maxParticles =
        typeof fxCfg.MAX_PARTICLES === 'number' && fxCfg.MAX_PARTICLES >= 0
          ? fxCfg.MAX_PARTICLES
          : 96;
      this.maxEffects =
        typeof fxCfg.MAX_EFFECTS === 'number' && fxCfg.MAX_EFFECTS >= 0
          ? fxCfg.MAX_EFFECTS
          : 48;
      this.impactDuration =
        typeof fxCfg.REFLECTION_IMPACT_DURATION === 'number' && fxCfg.REFLECTION_IMPACT_DURATION > 0
          ? fxCfg.REFLECTION_IMPACT_DURATION
          : 0.34;
      this.sparkLifetime =
        typeof fxCfg.SPARK_LIFETIME === 'number' && fxCfg.SPARK_LIFETIME > 0
          ? fxCfg.SPARK_LIFETIME
          : 0.28;
      this.emitterFlashDuration =
        typeof fxCfg.EMITTER_FLASH_DURATION === 'number' && fxCfg.EMITTER_FLASH_DURATION > 0
          ? fxCfg.EMITTER_FLASH_DURATION
          : 0.28;

      this.particles = [];
      this.effects = [];
      this._freeParticles = [];
      this.reflectionKeys = new Set();
      this.paused = false;
    }

    setPaused(paused) {
      this.paused = Boolean(paused);
    }

    isPaused() {
      return Boolean(this.paused);
    }

    reset() {
      this.particles.length = 0;
      this.effects.length = 0;
      this.reflectionKeys.clear();
      this.paused = false;
    }

    clear() {
      this.particles.length = 0;
      this.effects.length = 0;
      this.reflectionKeys.clear();
    }

    getStats() {
      return {
        particleCount: this.particles.length,
        effectCount: this.effects.length,
        maxParticles: this.maxParticles,
        maxEffects: this.maxEffects,
        paused: this.paused,
        trackedReflections: this.reflectionKeys.size,
      };
    }

    pushEffect(effect) {
      if (!this.enabled || !effect || this.maxEffects <= 0) return false;
      if (this.effects.length >= this.maxEffects) {
        this.effects.shift();
      }
      this.effects.push(effect);
      return true;
    }

    createParticle(options) {
      if (!this.enabled || this.maxParticles <= 0) return null;
      if (this.particles.length >= this.maxParticles) {
        return null;
      }
      const opts = options || {};
      const particle = this._freeParticles.pop() || {};
      particle.x = typeof opts.x === 'number' ? opts.x : 0;
      particle.y = typeof opts.y === 'number' ? opts.y : 0;
      particle.vx = typeof opts.vx === 'number' ? opts.vx : 0;
      particle.vy = typeof opts.vy === 'number' ? opts.vy : 0;
      particle.drag = typeof opts.drag === 'number' ? opts.drag : 0.92;
      particle.radius = typeof opts.radius === 'number' ? opts.radius : 1.8;
      particle.age = 0;
      particle.duration =
        typeof opts.duration === 'number' && opts.duration > 0
          ? opts.duration
          : this.sparkLifetime;
      particle.color = opts.color || '#e0faff';
      particle.rgb = opts.rgb || '34, 211, 238';
      particle.alpha = typeof opts.alpha === 'number' ? opts.alpha : 0.92;
      particle.finished = false;
      this.particles.push(particle);
      return particle;
    }

    spawnRing(x, y, options) {
      const opts = options || {};
      return this.pushEffect({
        kind: 'ring',
        x,
        y,
        startRadius: typeof opts.startRadius === 'number' ? opts.startRadius : 6,
        endRadius: typeof opts.endRadius === 'number' ? opts.endRadius : 24,
        lineWidth: typeof opts.lineWidth === 'number' ? opts.lineWidth : 1.8,
        rgb: opts.rgb || '34, 211, 238',
        alpha: typeof opts.alpha === 'number' ? opts.alpha : 0.72,
        age: 0,
        duration:
          typeof opts.duration === 'number' && opts.duration > 0
            ? opts.duration
            : this.impactDuration,
        finished: false,
      });
    }

    spawnImpactGlow(x, y, options) {
      const opts = options || {};
      return this.pushEffect({
        kind: 'glow',
        x,
        y,
        radius: typeof opts.radius === 'number' ? opts.radius : 18,
        rgb: opts.rgb || '56, 189, 248',
        alpha: typeof opts.alpha === 'number' ? opts.alpha : 0.65,
        age: 0,
        duration:
          typeof opts.duration === 'number' && opts.duration > 0
            ? opts.duration
            : this.impactDuration * 0.75,
        finished: false,
      });
    }

    spawnDirectionalFlash(x, y, dirX, dirY, options) {
      const opts = options || {};
      const len = Math.hypot(dirX || 0, dirY || 0) || 1;
      return this.pushEffect({
        kind: 'flash',
        x,
        y,
        dirX: (dirX || 1) / len,
        dirY: (dirY || 0) / len,
        length: typeof opts.length === 'number' ? opts.length : 30,
        rgb: opts.rgb || '224, 250, 255',
        alpha: typeof opts.alpha === 'number' ? opts.alpha : 0.85,
        age: 0,
        duration:
          typeof opts.duration === 'number' && opts.duration > 0
            ? opts.duration
            : Math.min(0.22, this.impactDuration * 0.65),
        finished: false,
      });
    }

    spawnReflectionImpact(hitPoint, outgoingDir, normal, options) {
      if (!this.enabled || !hitPoint) return false;
      const opts = options || {};
      const ox = outgoingDir ? outgoingDir.x : (normal ? normal.x : 1);
      const oy = outgoingDir ? outgoingDir.y : (normal ? normal.y : 0);
      const nx = normal ? normal.x : ox;
      const ny = normal ? normal.y : oy;
      const baseAngle = Math.atan2(nx, ny);
      const baseDirAngle = Math.atan2(ny, nx);

      this.spawnImpactGlow(hitPoint.x, hitPoint.y, {
        radius: opts.glowRadius || 19,
        rgb: '56, 189, 248',
        alpha: 0.72,
        duration: this.impactDuration * 0.75,
      });
      this.spawnRing(hitPoint.x, hitPoint.y, {
        startRadius: 4,
        endRadius: opts.ringRadius || 24,
        lineWidth: 1.8,
        rgb: '34, 211, 238',
        alpha: 0.7,
        duration: this.impactDuration,
      });
      this.spawnDirectionalFlash(hitPoint.x, hitPoint.y, ox, oy, {
        length: opts.flashLength || 32,
        rgb: '224, 250, 255',
        alpha: 0.88,
        duration: this.impactDuration * 0.6,
      });

      const sparkCount = typeof opts.sparkCount === 'number' ? opts.sparkCount : 4;
      for (let i = 0; i < sparkCount; i++) {
        const spread = ((i - (sparkCount - 1) * 0.5) * 0.42) + (baseAngle * 0);
        const angle = baseDirAngle + spread;
        const speed = 52 + (i % 2) * 34;
        this.createParticle({
          x: hitPoint.x + ox * 2,
          y: hitPoint.y + oy * 2,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: i % 2 === 0 ? 1.7 : 1.2,
          duration: this.sparkLifetime,
          color: i === 0 ? '#ffffff' : '#38bdf8',
          rgb: i % 3 === 0 ? '167, 139, 250' : '34, 211, 238',
          alpha: 0.9,
        });
      }
      return true;
    }

    syncReflections(segments, resetTracking, suppressSpawn) {
      if (resetTracking) {
        this.reflectionKeys.clear();
      }
      if (!Array.isArray(segments) || segments.length === 0) {
        this.reflectionKeys.clear();
        return 0;
      }

      const nextKeys = new Set();
      let spawnedCount = 0;

      for (let i = 0; i < segments.length; i++) {
        const seg = segments[i];
        if (!seg || !seg.reflected || !seg.hitPoint) continue;

        const nextSeg = segments[i + 1];
        let ox = seg.hitNormal ? seg.hitNormal.x : 1;
        let oy = seg.hitNormal ? seg.hitNormal.y : 0;
        if (nextSeg) {
          const ndx = nextSeg.endX - nextSeg.startX;
          const ndy = nextSeg.endY - nextSeg.startY;
          const nlen = Math.hypot(ndx, ndy) || 1;
          ox = ndx / nlen;
          oy = ndy / nlen;
        }

        const key = `${i}:${Math.round(seg.hitPoint.x)}:${Math.round(seg.hitPoint.y)}:${Math.round(ox * 100)}:${Math.round(oy * 100)}`;
        nextKeys.add(key);

        if (!suppressSpawn && !this.reflectionKeys.has(key)) {
          this.spawnReflectionImpact(seg.hitPoint, { x: ox, y: oy }, seg.hitNormal);
          spawnedCount += 1;
        }
      }

      this.reflectionKeys = nextKeys;
      return spawnedCount;
    }

    spawnEmitterFlash(x, y, dir) {
      if (!this.enabled) return false;
      const dx = dir ? dir.x : 1;
      const dy = dir ? dir.y : 0;
      this.spawnImpactGlow(x, y, {
        radius: 17,
        rgb: '34, 211, 238',
        alpha: 0.72,
        duration: this.emitterFlashDuration,
      });
      this.spawnDirectionalFlash(x, y, dx, dy, {
        length: 26,
        rgb: '224, 250, 255',
        alpha: 0.85,
        duration: this.emitterFlashDuration * 0.8,
      });

      const baseAngle = Math.atan2(dy, dx);
      for (let i = -1; i <= 1; i++) {
        const a = baseAngle + i * 0.38;
        const speed = 42 + Math.abs(i) * 14;
        this.createParticle({
          x,
          y,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          radius: 1.4,
          duration: this.emitterFlashDuration,
          color: '#e0faff',
          rgb: '34, 211, 238',
          alpha: 0.85,
        });
      }
      return true;
    }

    spawnNozzleParticle(x, y, dir, cellSize) {
      if (!this.enabled) return null;
      const dx = dir ? dir.x : 1;
      const dy = dir ? dir.y : 0;
      const perpX = -dy;
      const perpY = dx;
      const lateral = (Math.random() - 0.5) * (cellSize ? cellSize * 0.14 : 9);
      const speed = (cellSize || 64) * (0.45 + Math.random() * 0.3);

      return this.createParticle({
        x: x + perpX * lateral,
        y: y + perpY * lateral,
        vx: dx * speed + perpX * (lateral * 0.6),
        vy: dy * speed + perpY * (lateral * 0.6),
        drag: 0.95,
        radius: 1.1 + Math.random() * 0.9,
        duration: Math.max(0.24, this.sparkLifetime * 1.1),
        color: '#a5f3fc',
        rgb: '34, 211, 238',
        alpha: 0.75,
      });
    }

    update(deltaTime) {
      if (this.paused || !(typeof deltaTime === 'number' && Number.isFinite(deltaTime) && deltaTime > 0)) {
        return;
      }

      for (let i = this.effects.length - 1; i >= 0; i--) {
        const fx = this.effects[i];
        fx.age += deltaTime;
        if (fx.age >= fx.duration) {
          fx.age = fx.duration;
          fx.finished = true;
          this.effects.splice(i, 1);
        }
      }

      const dragStep = Math.pow(0.92, deltaTime * 60);
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.age += deltaTime;
        if (pt.age >= pt.duration) {
          pt.age = pt.duration;
          pt.finished = true;
          const last = this.particles.pop();
          if (i < this.particles.length) {
            this.particles[i] = last;
          }
          if (this._freeParticles.length < this.maxParticles) {
            this._freeParticles.push(pt);
          }
          continue;
        }
        pt.x += pt.vx * deltaTime;
        pt.y += pt.vy * deltaTime;
        pt.vx *= dragStep;
        pt.vy *= dragStep;
      }
    }

    render(ctx) {
      if (!ctx || !this.enabled) return;

      for (let i = 0; i < this.effects.length; i++) {
        const fx = this.effects[i];
        const t = fx.duration > 0 ? Math.min(1, fx.age / fx.duration) : 1;
        const fade = 1 - t;

        if (fx.kind === 'ring') {
          const eased = 1 - Math.pow(1 - t, 2);
          const r = fx.startRadius + (fx.endRadius - fx.startRadius) * eased;
          ctx.save();
          ctx.strokeStyle = `rgba(${fx.rgb}, ${(fx.alpha * fade).toFixed(3)})`;
          ctx.lineWidth = Math.max(0.75, fx.lineWidth * (1 - t * 0.45));
          ctx.beginPath();
          ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        } else if (fx.kind === 'glow') {
          const r = fx.radius * (0.75 + 0.45 * t);
          ctx.save();
          const grad = ctx.createRadialGradient(fx.x, fx.y, 0.5, fx.x, fx.y, r);
          grad.addColorStop(0, `rgba(224, 250, 255, ${(fx.alpha * fade).toFixed(3)})`);
          grad.addColorStop(0.45, `rgba(${fx.rgb}, ${(fx.alpha * 0.55 * fade).toFixed(3)})`);
          grad.addColorStop(1, `rgba(${fx.rgb}, 0)`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (fx.kind === 'flash') {
          const ex = fx.x + fx.dirX * fx.length * (0.65 + 0.35 * t);
          const ey = fx.y + fx.dirY * fx.length * (0.65 + 0.35 * t);
          ctx.save();
          const grad = ctx.createLinearGradient(fx.x, fx.y, ex, ey);
          grad.addColorStop(0, `rgba(${fx.rgb}, ${(fx.alpha * fade).toFixed(3)})`);
          grad.addColorStop(1, `rgba(${fx.rgb}, 0)`);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 2.6 * fade + 0.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(fx.x, fx.y);
          ctx.lineTo(ex, ey);
          ctx.stroke();
          ctx.restore();
        }
      }

      for (let i = 0; i < this.particles.length; i++) {
        const pt = this.particles[i];
        const t = pt.duration > 0 ? Math.min(1, pt.age / pt.duration) : 1;
        const alpha = pt.alpha * (1 - t);
        const r = pt.radius * (1 - t * 0.4);
        if (alpha <= 0.01 || r <= 0.1) continue;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.color || `rgb(${pt.rgb})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { EffectsManager };
  }

  if (global) {
    global.LaserViaduct = global.LaserViaduct || {};
    global.LaserViaduct.EffectsManager = EffectsManager;
  }
})(typeof window !== 'undefined' ? window : globalThis);
