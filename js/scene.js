/**
 * Laser Viaduct — Gameplay Scene Foundation
 * Phase 2: Extensible scene lifecycle and entity/collider registries.
 * Note: Laser emission, reflection, and collision physics are deferred to later phases.
 */
(function (global) {
  'use strict';

  class GameplayScene {
    constructor(config) {
      this.config = config;
      this.levelConfig = null;
      this.isInitialized = false;
      this.sceneTime = 0;

      // Extensible registries for upcoming game objects, colliders, and effects
      this.entities = [];
      this.colliders = [];
      this.effects = [];

      // Pre-allocated hovered grid cell state (avoids per-frame allocations)
      this.hoveredCell = {
        active: false,
        col: -1,
        row: -1,
        x: 0,
        y: 0,
        size: config.CANVAS.GRID_SIZE,
      };
    }

    initializeLevel(levelConfig) {
      this.destroyGameplay();

      this.levelConfig = levelConfig || this.config.LEVELS[0];
      this.sceneTime = 0;
      this.entities.length = 0;
      this.colliders.length = 0;
      this.effects.length = 0;
      this.hoveredCell.active = false;
      this.isInitialized = true;
    }

    updateGameplay(deltaTime, inputManager) {
      if (!this.isInitialized) return;

      this.sceneTime += deltaTime;

      // Track laboratory grid cursor cell cleanly for upcoming interactive placement
      if (inputManager) {
        const pointer = inputManager.getPointer();
        if (pointer.insideCanvas) {
          const cellSize = this.hoveredCell.size;
          const col = Math.floor(pointer.x / cellSize);
          const row = Math.floor(pointer.y / cellSize);
          this.hoveredCell.active = true;
          this.hoveredCell.col = col;
          this.hoveredCell.row = row;
          this.hoveredCell.x = col * cellSize;
          this.hoveredCell.y = row * cellSize;
        } else {
          this.hoveredCell.active = false;
        }
      }

      // Extensible update loop for registered scene entities
      for (let i = 0; i < this.entities.length; i++) {
        const entity = this.entities[i];
        if (entity && typeof entity.update === 'function') {
          entity.update(deltaTime);
        }
      }
    }

    renderGameplay(ctx) {
      if (!this.isInitialized) return;

      // Subtle blueprint calibration cell highlight when cursor is over the chamber floor
      if (this.hoveredCell.active) {
        const { x, y, size } = this.hoveredCell;
        ctx.save();
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.24)';
        ctx.fillStyle = 'rgba(34, 211, 238, 0.04)';
        ctx.lineWidth = 1;
        ctx.fillRect(x + 1, y + 1, size - 2, size - 2);
        ctx.strokeRect(x + 1, y + 1, size - 2, size - 2);
        ctx.restore();
      }

      // Extensible render pass for registered gameplay objects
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
      if (!this.isInitialized || !this.levelConfig) return;

      const { LOGICAL_WIDTH: w, LOGICAL_HEIGHT: h } = this.config.CANVAS;

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.strokeStyle = 'rgba(34, 211, 238, 0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(w * 0.5 - 195, h * 0.5 - 42, 390, 84);

      ctx.fillStyle = 'rgba(16, 23, 38, 0.72)';
      ctx.fillRect(w * 0.5 - 195, h * 0.5 - 42, 390, 84);

      ctx.font = '600 13px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = this.config.PALETTE.cyanElectric;
      ctx.fillText(
        `${this.levelConfig.code} // ${this.levelConfig.name.toUpperCase()}`,
        w * 0.5,
        h * 0.5 - 12
      );

      ctx.font = '400 11px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
      ctx.fillText(
        'SCENE ARCHITECTURE READY — AWAITING PHASE 03 OPTICS',
        w * 0.5,
        h * 0.5 + 14
      );
      ctx.restore();
    }

    resetGameplay() {
      if (!this.isInitialized) return;
      this.initializeLevel(this.levelConfig);
    }

    destroyGameplay() {
      this.entities.length = 0;
      this.colliders.length = 0;
      this.effects.length = 0;
      this.hoveredCell.active = false;
      this.sceneTime = 0;
      this.isInitialized = false;
    }
  }

  global.LaserViaduct = global.LaserViaduct || {};
  global.LaserViaduct.GameplayScene = GameplayScene;
})(window);
