/**
 * Laser Viaduct — Core Game Engine & State Manager
 * Phase 1: Initializes game state, Canvas viewport, and vacuum-tube lab atmosphere.
 * Note: Laser reflection mechanics and collision detection are deferred to later phases.
 */
(function (global) {
  'use strict';

  class GameEngine {
    constructor(canvas, config) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.config = config;

      // Initialize core Phase 1 state on the main menu
      this.state = config.createInitialState();
      this.previousScreenBeforeSettings = this.state.currentScreen;

      this.particles = this.createAmbientParticles();
      this.animationFrameId = null;
      this.lastTimestamp = 0;
      this.elapsedTime = 0;
      this.onStateChange = null;

      this.handleResize = this.resizeCanvas.bind(this);
      this.loop = this.loop.bind(this);
    }

    init(onStateChange) {
      this.onStateChange = onStateChange;
      this.resizeCanvas();
      window.addEventListener('resize', this.handleResize);
      this.notifyStateChange();
      this.startLoop();
    }

    destroy() {
      if (this.animationFrameId !== null) {
        cancelAnimationFrame(this.animationFrameId);
        this.animationFrameId = null;
      }
      window.removeEventListener('resize', this.handleResize);
    }

    getState() {
      return {
        ...this.state,
        unlockedLevels: [...this.state.unlockedLevels],
        settings: { ...this.state.settings },
      };
    }

    notifyStateChange() {
      if (typeof this.onStateChange === 'function') {
        this.onStateChange(this.getState());
      }
    }

    selectLevel(levelId) {
      if (!this.state.unlockedLevels.includes(levelId)) {
        return;
      }
      this.state.currentLevel = levelId;
      this.notifyStateChange();
    }

    startGame(levelId) {
      const targetLevel = levelId || this.state.currentLevel;
      if (!this.state.unlockedLevels.includes(targetLevel)) {
        return;
      }
      this.state.currentLevel = targetLevel;
      this.state.currentScreen = this.config.SCREENS.GAME;
      this.state.gameStarted = true;
      this.state.isPaused = false;
      this.notifyStateChange();
    }

    togglePause() {
      if (this.state.currentScreen !== this.config.SCREENS.GAME) {
        return;
      }
      this.state.isPaused = !this.state.isPaused;
      this.notifyStateChange();
    }

    returnToMenu() {
      this.state.currentScreen = this.config.SCREENS.MENU;
      this.state.gameStarted = false;
      this.state.isPaused = false;
      this.notifyStateChange();
    }

    setSettingsOpen(isOpen) {
      if (isOpen) {
        if (this.state.currentScreen !== this.config.SCREENS.SETTINGS) {
          this.previousScreenBeforeSettings = this.state.currentScreen;
          this.state.currentScreen = this.config.SCREENS.SETTINGS;
        }
      } else {
        this.state.currentScreen =
          this.previousScreenBeforeSettings || this.config.SCREENS.MENU;
      }
      this.notifyStateChange();
    }

    updateSetting(key, value) {
      if (!(key in this.state.settings)) {
        return;
      }
      this.state.settings[key] = Boolean(value);
      this.notifyStateChange();
    }

    resizeCanvas() {
      if (!this.canvas || !this.ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const { LOGICAL_WIDTH, LOGICAL_HEIGHT } = this.config.CANVAS;

      this.canvas.width = LOGICAL_WIDTH * dpr;
      this.canvas.height = LOGICAL_HEIGHT * dpr;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    createAmbientParticles() {
      const { LOGICAL_WIDTH, LOGICAL_HEIGHT, PARTICLE_COUNT } = this.config.CANVAS;
      const particles = [];

      for (let i = 0; i < PARTICLE_COUNT; i++) {
        particles.push({
          x: Math.random() * LOGICAL_WIDTH,
          y: Math.random() * LOGICAL_HEIGHT,
          radius: 0.8 + Math.random() * 1.6,
          vx: (Math.random() - 0.5) * 8,
          vy: -4 - Math.random() * 10,
          alpha: 0.15 + Math.random() * 0.35,
          isWarm: i % 5 === 0,
        });
      }

      return particles;
    }

    startLoop() {
      this.lastTimestamp = performance.now();
      this.animationFrameId = requestAnimationFrame(this.loop);
    }

    loop(timestamp) {
      const deltaSeconds = Math.min((timestamp - this.lastTimestamp) / 1000, 0.05);
      this.lastTimestamp = timestamp;

      if (!this.state.isPaused) {
        this.elapsedTime += deltaSeconds;
        this.updateAmbientParticles(deltaSeconds);
      }

      this.render();
      this.animationFrameId = requestAnimationFrame(this.loop);
    }

    updateAmbientParticles(dt) {
      if (!this.state.settings.ambientEffects) return;

      const { LOGICAL_WIDTH, LOGICAL_HEIGHT } = this.config.CANVAS;
      for (const p of this.particles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        if (p.y < -8) {
          p.y = LOGICAL_HEIGHT + 8;
          p.x = Math.random() * LOGICAL_WIDTH;
        }
        if (p.x < -8) p.x = LOGICAL_WIDTH + 8;
        if (p.x > LOGICAL_WIDTH + 8) p.x = -8;
      }
    }

    render() {
      if (!this.ctx) return;
      const ctx = this.ctx;
      const { LOGICAL_WIDTH: w, LOGICAL_HEIGHT: h } = this.config.CANVAS;

      this.drawBackground(ctx, w, h);

      if (this.state.settings.showGrid) {
        this.drawCalibrationGrid(ctx, w, h);
      }

      this.drawLaboratoryArchitecture(ctx, w, h);

      if (this.state.settings.ambientEffects) {
        this.drawParticles(ctx);
      }

      if (this.state.currentScreen === this.config.SCREENS.GAME) {
        this.drawChamberStandbyIndicator(ctx, w, h);
      }
    }

    drawBackground(ctx, w, h) {
      const p = this.config.PALETTE;

      const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0, p.navyMid);
      bgGrad.addColorStop(0.55, p.navyDeep);
      bgGrad.addColorStop(1, p.chasmFloor);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Subtle atmospheric glows (cyan left, tungsten right, purple center-top)
      const cyanGlow = ctx.createRadialGradient(w * 0.2, h * 0.48, 10, w * 0.2, h * 0.48, 340);
      cyanGlow.addColorStop(0, 'rgba(34, 211, 238, 0.08)');
      cyanGlow.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = cyanGlow;
      ctx.fillRect(0, 0, w, h);

      const tungstenGlow = ctx.createRadialGradient(w * 0.82, h * 0.52, 10, w * 0.82, h * 0.52, 320);
      tungstenGlow.addColorStop(0, 'rgba(245, 158, 11, 0.075)');
      tungstenGlow.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = tungstenGlow;
      ctx.fillRect(0, 0, w, h);

      const purpleGlow = ctx.createRadialGradient(w * 0.5, h * 0.14, 10, w * 0.5, h * 0.14, 300);
      purpleGlow.addColorStop(0, 'rgba(139, 92, 246, 0.07)');
      purpleGlow.addColorStop(1, 'rgba(139, 92, 246, 0)');
      ctx.fillStyle = purpleGlow;
      ctx.fillRect(0, 0, w, h);
    }

    drawCalibrationGrid(ctx, w, h) {
      const step = this.config.CANVAS.GRID_SIZE;
      const halfStep = step / 2;

      ctx.save();
      ctx.lineWidth = 1;

      // Minor subdivisions
      ctx.strokeStyle = this.config.PALETTE.gridSubLine;
      ctx.beginPath();
      for (let x = halfStep; x < w; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = halfStep; y < h; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();

      // Major laboratory grid lines
      ctx.strokeStyle = this.config.PALETTE.gridLine;
      ctx.beginPath();
      for (let x = 0; x <= w; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = 0; y <= h; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    drawLaboratoryArchitecture(ctx, w, h) {
      const p = this.config.PALETTE;
      const pulse = this.state.settings.ambientEffects
        ? 0.65 + 0.35 * Math.sin(this.elapsedTime * 1.8)
        : 0.75;

      ctx.save();

      // Central chasm void silhouette
      const chasmLeft = w * 0.28;
      const chasmRight = w * 0.72;
      const chasmGrad = ctx.createLinearGradient(0, h * 0.18, 0, h);
      chasmGrad.addColorStop(0, 'rgba(4, 7, 15, 0.15)');
      chasmGrad.addColorStop(0.5, 'rgba(4, 7, 15, 0.55)');
      chasmGrad.addColorStop(1, 'rgba(2, 4, 10, 0.9)');
      ctx.fillStyle = chasmGrad;
      ctx.fillRect(chasmLeft, 0, chasmRight - chasmLeft, h);

      // Left and right laboratory platform ledges
      ctx.fillStyle = 'rgba(16, 23, 38, 0.58)';
      ctx.fillRect(0, h * 0.18, chasmLeft, h * 0.64);
      ctx.fillRect(chasmRight, h * 0.18, w - chasmRight, h * 0.64);

      // Chasm edge rails
      ctx.strokeStyle = p.chasmEdge;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(chasmLeft, h * 0.14);
      ctx.lineTo(chasmLeft, h * 0.86);
      ctx.moveTo(chasmRight, h * 0.14);
      ctx.lineTo(chasmRight, h * 0.86);
      ctx.stroke();

      // Vacuum tube filament nodes along perimeter rails
      const tubePositions = [
        { x: chasmLeft - 28, y: h * 0.28, color: p.tungstenWarm },
        { x: chasmLeft - 28, y: h * 0.72, color: p.cyanElectric },
        { x: chasmRight + 28, y: h * 0.28, color: p.cyanElectric },
        { x: chasmRight + 28, y: h * 0.72, color: p.tungstenWarm },
      ];

      for (const node of tubePositions) {
        ctx.save();
        // Outer housing ring
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(node.x, node.y, 12, 0, Math.PI * 2);
        ctx.stroke();

        // Warm tungsten / cyan filament core
        const glow = ctx.createRadialGradient(node.x, node.y, 1, node.x, node.y, 26);
        const rgb = node.color === p.tungstenWarm ? '245, 158, 11' : '34, 211, 238';
        glow.addColorStop(0, `rgba(${rgb}, ${0.5 * pulse})`);
        glow.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(node.x, node.y, 26, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(${rgb}, ${0.85 * pulse})`;
        ctx.beginPath();
        ctx.arc(node.x, node.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Subtle center viaduct alignment ticks
      ctx.strokeStyle = 'rgba(139, 92, 246, 0.22)';
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 10]);
      ctx.beginPath();
      ctx.moveTo(chasmLeft + 16, h * 0.5);
      ctx.lineTo(chasmRight - 16, h * 0.5);
      ctx.stroke();

      ctx.restore();
    }

    drawParticles(ctx) {
      ctx.save();
      for (const p of this.particles) {
        ctx.fillStyle = p.isWarm
          ? `rgba(245, 158, 11, ${p.alpha})`
          : `rgba(56, 189, 248, ${p.alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    drawChamberStandbyIndicator(ctx, w, h) {
      const level =
        this.config.LEVELS.find((lvl) => lvl.id === this.state.currentLevel) ||
        this.config.LEVELS[0];

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      // Subtle center reticle frame
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(w * 0.5 - 190, h * 0.5 - 42, 380, 84);

      ctx.fillStyle = 'rgba(16, 23, 38, 0.72)';
      ctx.fillRect(w * 0.5 - 190, h * 0.5 - 42, 380, 84);

      ctx.font = '600 13px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = this.config.PALETTE.cyanElectric;
      ctx.fillText(
        `${level.code} // ${level.name.toUpperCase()}`,
        w * 0.5,
        h * 0.5 - 12
      );

      ctx.font = '400 11px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
      ctx.fillText(
        'CANVAS STAGE INITIALIZED — READY FOR PHASE 02 OPTICS',
        w * 0.5,
        h * 0.5 + 14
      );
      ctx.restore();
    }
  }

  global.LaserViaduct = global.LaserViaduct || {};
  global.LaserViaduct.GameEngine = GameEngine;
})(window);
