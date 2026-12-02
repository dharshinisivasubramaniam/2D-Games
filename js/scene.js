/**
 * Laser Viaduct — Gameplay Scene
 * Phase 3: Integrates PuzzleBoard, LaserEmitter, TargetReceiver, and Bumpers.
 * Note: Laser beam propagation, reflection physics, and collisions are deferred to later phases.
 */
(function (global) {
  'use strict';

  class GameplayScene {
    constructor(config) {
      this.config = config;
      this.levelConfig = null;
      this.isInitialized = false;
      this.sceneTime = 0;

      const ns = global.LaserViaduct || {};
      this.board = ns.PuzzleBoard ? new ns.PuzzleBoard(config) : null;

      this.emitter = null;
      this.receiver = null;
      this.bumpers = [];

      // Extensible registries for entities, colliders, and effects
      this.entities = [];
      this.colliders = [];
      this.effects = [];

      // Pre-allocated hovered grid cell state (avoids per-frame allocations)
      this.hoveredCell = {
        active: false,
        col: -1,
        row: -1,
        isChasm: false,
      };
    }

    initializeLevel(levelConfig) {
      this.destroyGameplay();

      const ns = global.LaserViaduct || {};
      this.levelConfig = levelConfig || this.config.LEVELS[0];
      this.sceneTime = 0;

      if (!this.board && ns.PuzzleBoard) {
        this.board = new ns.PuzzleBoard(this.config);
      }

      if (this.board) {
        this.board.initializeBoard(this.levelConfig);
      }

      if (ns.LaserEmitter && this.levelConfig.emitter) {
        this.emitter = new ns.LaserEmitter(this.levelConfig.emitter);
        this.emitter.syncScreenPosition(this.board);
      }

      if (ns.TargetReceiver && this.levelConfig.receiver) {
        this.receiver = new ns.TargetReceiver(this.levelConfig.receiver);
        this.receiver.syncScreenPosition(this.board);
      }

      if (ns.Bumper && Array.isArray(this.levelConfig.bumpers)) {
        for (let i = 0; i < this.levelConfig.bumpers.length; i++) {
          const bumper = new ns.Bumper(this.levelConfig.bumpers[i]);
          bumper.syncScreenPosition(this.board);
          this.bumpers.push(bumper);
          this.entities.push(bumper);
        }
      }

      if (this.emitter) {
        this.entities.push(this.emitter);
      }
      if (this.receiver) {
        this.entities.push(this.receiver);
      }

      this.hoveredCell.active = false;
      this.hoveredCell.col = -1;
      this.hoveredCell.row = -1;
      this.hoveredCell.isChasm = false;
      this.isInitialized = true;
    }

    handleViewportResize() {
      if (!this.isInitialized || !this.board) return;
      this.board.computeLayoutMetrics();
      for (let i = 0; i < this.entities.length; i++) {
        if (typeof this.entities[i].syncScreenPosition === 'function') {
          this.entities[i].syncScreenPosition(this.board);
        }
      }
    }

    updateGameplay(deltaTime, inputManager) {
      if (!this.isInitialized) return;

      this.sceneTime += deltaTime;

      if (inputManager && this.board) {
        const pointer = inputManager.getPointer();
        if (pointer.insideCanvas) {
          const hit = this.board.screenToGrid(pointer.x, pointer.y);
          if (hit.inside) {
            this.hoveredCell.active = true;
            this.hoveredCell.col = hit.col;
            this.hoveredCell.row = hit.row;
            this.hoveredCell.isChasm = hit.isChasm;
          } else {
            this.hoveredCell.active = false;
            this.hoveredCell.col = -1;
            this.hoveredCell.row = -1;
            this.hoveredCell.isChasm = false;
          }
        } else {
          this.hoveredCell.active = false;
        }
      }

      for (let i = 0; i < this.entities.length; i++) {
        const entity = this.entities[i];
        if (entity && typeof entity.update === 'function') {
          entity.update(deltaTime);
        }
      }
    }

    renderEnvironment(ctx, settings, elapsedTime) {
      if (!this.isInitialized || !this.board) return;
      this.board.renderBoard(ctx, {
        showGrid: settings ? settings.showGrid : true,
        ambientEffects: settings ? settings.ambientEffects : true,
        hoveredCell: this.hoveredCell,
        elapsedTime,
      });
    }

    renderGameplay(ctx) {
      if (!this.isInitialized) return;

      for (let i = 0; i < this.entities.length; i++) {
        const entity = this.entities[i];
        if (entity && typeof entity.render === 'function') {
          entity.render(ctx);
        }
      }
    }

    renderEffects(ctx) {
      if (!this.isInitialized) return;

      for (let i = 0; i < this.effects.length; i++) {
        const effect = this.effects[i];
        if (effect && typeof effect.render === 'function') {
          effect.render(ctx);
        }
      }
    }

    renderHud(ctx) {
      if (!this.isInitialized || !this.levelConfig || !this.board) return;

      const { LOGICAL_WIDTH: w, LOGICAL_HEIGHT: h } = this.config.CANVAS;
      const p = this.config.PALETTE;
      const barY = h - 22;

      ctx.save();
      ctx.font = '500 11px "JetBrains Mono", Consolas, monospace';
      ctx.textBaseline = 'middle';

      // Left calibration telemetry: board dimensions & difficulty
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
      const dimsLabel = `GRID ${this.board.cols}x${this.board.rows}  //  CLASS: ${(this.levelConfig.difficulty || 'STANDARD').toUpperCase()}`;
      ctx.fillText(dimsLabel, 28, barY);

      // Right calibration telemetry: hovered grid cell readout
      ctx.textAlign = 'right';
      if (this.hoveredCell.active) {
        const colStr = String(this.hoveredCell.col).padStart(2, '0');
        const rowStr = String(this.hoveredCell.row).padStart(2, '0');
        const zone = this.hoveredCell.isChasm ? 'CHASM VOID' : 'PLATFORM';
        ctx.fillStyle = this.hoveredCell.isChasm ? p.tungstenWarm : p.cyanElectric;
        ctx.fillText(`CELL [${colStr}, ${rowStr}] // ${zone}`, w - 28, barY);
      } else {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.fillText('CELL [--, --] // STANDBY', w - 28, barY);
      }

      ctx.restore();
    }

    resetGameplay() {
      if (!this.isInitialized) return;
      if (this.board) {
        this.board.resetBoard();
      }
      this.initializeLevel(this.levelConfig);
    }

    destroyGameplay() {
      this.emitter = null;
      this.receiver = null;
      this.bumpers.length = 0;
      this.entities.length = 0;
      this.colliders.length = 0;
      this.effects.length = 0;
      this.hoveredCell.active = false;
      this.hoveredCell.col = -1;
      this.hoveredCell.row = -1;
      this.hoveredCell.isChasm = false;
      this.sceneTime = 0;
      this.isInitialized = false;
    }
  }

  global.LaserViaduct = global.LaserViaduct || {};
  global.LaserViaduct.GameplayScene = GameplayScene;
})(window);
