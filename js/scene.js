/**
 * Laser Viaduct — Gameplay Scene
 * Phase 7: Puzzle completion detection, confirmation delay, scoring system,
 * success animation sequence, and interactive bumper/laser integration.
 */
(function (global) {
  'use strict';

  function calculateCompletionScore(stats, scoringConfig, includeBonus) {
    const s = stats || {};
    const cfg = scoringConfig || {};
    const initialScore =
      typeof cfg.INITIAL_SCORE === 'number'
        ? cfg.INITIAL_SCORE
        : (typeof cfg.initialScore === 'number' ? cfg.initialScore : 0);
    const movePoints =
      typeof cfg.MOVE_POINTS === 'number'
        ? cfg.MOVE_POINTS
        : (typeof cfg.movePoints === 'number' ? cfg.movePoints : 50);
    const rotationPoints =
      typeof cfg.ROTATION_POINTS === 'number'
        ? cfg.ROTATION_POINTS
        : (typeof cfg.rotationPoints === 'number' ? cfg.rotationPoints : 25);
    const completionBonus =
      typeof cfg.COMPLETION_BONUS === 'number'
        ? cfg.COMPLETION_BONUS
        : (typeof cfg.completionBonus === 'number' ? cfg.completionBonus : 500);

    const moves = Math.max(0, Number(s.successfulMoves) || 0);
    const rotations = Math.max(0, Number(s.successfulRotations) || 0);
    const bonus = includeBonus ? completionBonus : 0;
    return Math.max(0, initialScore + moves * movePoints + rotations * rotationPoints + bonus);
  }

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
      this.anodes = [];
      this.laser = null;
      this.previewLaser = ns.LaserBeam ? new ns.LaserBeam(config) : null;
      this.gameplayActive = true;

      this.selectedBumper = null;
      this.hoveredBumper = null;
      this.bumperFeedback = {
        reason: '',
        message: '',
        timer: 0,
      };
      this.dragState = {
        active: false,
        bumper: null,
        originCol: -1,
        originRow: -1,
        offsetX: 0,
        offsetY: 0,
        previewX: 0,
        previewY: 0,
        targetCol: -1,
        targetRow: -1,
        snapX: 0,
        snapY: 0,
        isValid: false,
        reason: 'VALID',
      };

      // Pre-allocated board bounds for ray termination
      this.boardBounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
      this.lastGeometrySignature = '';
      this._shadowBumpers = [];
      this._reflectionPreviewCache = { key: '', value: null };

      // Extensible registries for entities, colliders, and effects
      this.entities = [];
      this.colliders = [];
      this.effects = [];
      this.effectsManager = ns.EffectsManager ? new ns.EffectsManager(config) : null;
      this.audioManager = null;
      this.tutorialActionHandler = null;
      this.tutorialGuidance = {
        active: false,
        paused: false,
        focusTarget: 'none',
        focusPulse: 0,
        stepNumber: 0,
      };
      this.nozzleParticleCooldown = 0;
      this.suppressInitialReflectionFx = false;
      this.wasLaserActive = false;
      this.hadAnyExposedAnode = false;
      this.lastAudioThermalStatus = 'NORMAL';
      this.successParticles = [];
      this.screenGlowAlpha = 0;
      this.onCompletionSequenceFinished = null;
      this.onThermalFailure = null;

      const compCfg = (config && config.COMPLETION) || {};
      const scoreCfg = (config && config.SCORING) || {};
      const thermalCfg = (config && config.THERMAL) || {};
      const ambientTemp =
        typeof thermalCfg.AMBIENT_TEMPERATURE === 'number'
          ? thermalCfg.AMBIENT_TEMPERATURE
          : 22;
      const maxTemp =
        typeof thermalCfg.MAX_TEMPERATURE === 'number'
          ? thermalCfg.MAX_TEMPERATURE
          : 100;

      this.thermalState = {
        overheated: false,
        failureTriggered: false,
        failedAnode: null,
        failureReason: '',
        temperature: ambientTemp,
        maxTemperature: maxTemp,
        status: 'NORMAL',
        progress: 0,
      };

      this.completionState = {
        isConfirming: false,
        confirmationElapsed: 0,
        confirmationDelay:
          typeof compCfg.CONFIRMATION_DELAY === 'number' ? compCfg.CONFIRMATION_DELAY : 0.35,
        levelCompleted: false,
        completionTriggered: false,
        completionTime: 0,
        sequenceActive: false,
        sequenceElapsed: 0,
        sequenceDuration:
          typeof compCfg.SEQUENCE_DURATION === 'number' ? compCfg.SEQUENCE_DURATION : 0.9,
        screenPresented: false,
      };

      const initialScore =
        typeof scoreCfg.INITIAL_SCORE === 'number' ? scoreCfg.INITIAL_SCORE : 0;
      this.scoreState = {
        initialScore,
        successfulMoves: 0,
        successfulRotations: 0,
        completionBonusAwarded: false,
        currentScore: initialScore,
        finalScore: 0,
      };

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

      if (typeof ns.validateLevelConfig === 'function') {
        this.levelValidation = ns.validateLevelConfig(this.levelConfig, this.config);
      } else {
        this.levelValidation = null;
      }

      if (!this.board && ns.PuzzleBoard) {
        this.board = new ns.PuzzleBoard(this.config);
      }

      if (this.board) {
        this.board.initializeBoard(this.levelConfig);
        this.syncBoardBounds();
      }

      if (ns.LaserEmitter && this.levelConfig.emitter) {
        const fxCfg = (this.config && this.config.EFFECTS) || {};
        const emitterAnimSpeed =
          (this.config.INTERACTION &&
            (this.config.INTERACTION.EMITTER_ROTATION_ANIM_SPEED ||
              this.config.INTERACTION.ROTATION_ANIM_SPEED)) ||
          540;
        this.emitter = new ns.LaserEmitter({
          ...this.levelConfig.emitter,
          rotationAnimSpeed: emitterAnimSpeed,
          animSpeed: fxCfg.EMITTER_ANIM_SPEED,
          flashDuration: fxCfg.EMITTER_FLASH_DURATION,
        });
        this.emitter.isSelected = false;
        this.emitter.isHovered = false;
        this.emitter.syncScreenPosition(this.board);
      }

      if (ns.TargetReceiver && this.levelConfig.receiver) {
        const rxCfg = (this.config && this.config.RECEIVER) || {};
        const fxCfg = (this.config && this.config.EFFECTS) || {};
        const durSpeed =
          typeof fxCfg.RECEIVER_ACTIVATION_DURATION === 'number' &&
          fxCfg.RECEIVER_ACTIVATION_DURATION > 0
            ? 1 / fxCfg.RECEIVER_ACTIVATION_DURATION
            : 2.2;
        const receiverOpts = {
          housingRadiusRatio: rxCfg.HOUSING_RADIUS_RATIO,
          apertureRadiusRatio: rxCfg.APERTURE_RADIUS_RATIO,
          angularTolerance: rxCfg.DEFAULT_ANGULAR_TOLERANCE_DEG,
          activationSpeed: Math.max(rxCfg.ACTIVATION_SPEED || 4.5, durSpeed),
          deactivationSpeed: rxCfg.DEACTIVATION_SPEED,
          ...this.levelConfig.receiver,
        };
        this.receiver = new ns.TargetReceiver(receiverOpts);
        this.receiver.syncScreenPosition(this.board);
        this.resetReceiver();
      }

      const animSpeed =
        (this.config.INTERACTION &&
          (this.config.INTERACTION.BUMPER_ROTATION_ANIM_SPEED ||
            this.config.INTERACTION.ROTATION_ANIM_SPEED)) ||
        540;

      if (ns.Bumper && Array.isArray(this.levelConfig.bumpers)) {
        for (let i = 0; i < this.levelConfig.bumpers.length; i++) {
          const rawBumper = this.levelConfig.bumpers[i];
          const bumperOpts = {
            ...rawBumper,
            id: rawBumper.id || `BMP-${String(i + 1).padStart(2, '0')}`,
            rotationAnimSpeed: animSpeed,
          };
          const bumper = new ns.Bumper(bumperOpts);
          bumper.syncScreenPosition(this.board);
          this.bumpers.push(bumper);
          this.entities.push(bumper);
        }
      }

      if (ns.GlassAnode && Array.isArray(this.levelConfig.anodes)) {
        const tCfg = (this.config && this.config.THERMAL) || {};
        const fxCfg = (this.config && this.config.EFFECTS) || {};
        for (let i = 0; i < this.levelConfig.anodes.length; i++) {
          const anodeOpts = {
            ambientTemperature: tCfg.AMBIENT_TEMPERATURE,
            maxTemperature: tCfg.MAX_TEMPERATURE,
            heatingRate: tCfg.HEATING_RATE,
            coolingRate: tCfg.COOLING_RATE,
            temperatureDecayRate: tCfg.TEMPERATURE_DECAY_RATE,
            warningThreshold: tCfg.WARNING_THRESHOLD,
            criticalThreshold: tCfg.CRITICAL_THRESHOLD,
            overheatThreshold: tCfg.OVERHEAT_THRESHOLD,
            radiusRatio: tCfg.ANODE_RADIUS_RATIO,
            visualIntensity: fxCfg.ANODE_VISUAL_INTENSITY,
            ...this.levelConfig.anodes[i],
          };
          const anode = new ns.GlassAnode(anodeOpts);
          anode.syncScreenPosition(this.board);
          this.anodes.push(anode);
          this.entities.push(anode);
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
      this.clearBumperFeedback();
      this.resetLevelCompletion();
      this.resetThermalState();
      this.isInitialized = true;
      this.suppressInitialReflectionFx = true;
      this.wasLaserActive = false;
      this.hadAnyExposedAnode = false;
      this.lastAudioThermalStatus = 'NORMAL';

      this.initializeLaser();
    }

    syncBoardBounds() {
      if (!this.board) return;
      this.boardBounds.minX = this.board.originX;
      this.boardBounds.minY = this.board.originY;
      this.boardBounds.maxX = this.board.originX + this.board.boardWidth;
      this.boardBounds.maxY = this.board.originY + this.board.boardHeight;
    }

    computeGeometrySignature() {
      let sig = `${this.boardBounds.minX},${this.boardBounds.minY},${this.boardBounds.maxX},${this.boardBounds.maxY}`;
      if (this.emitter) {
        sig += `|E:${this.emitter.position.x.toFixed(2)},${this.emitter.position.y.toFixed(2)},${this.emitter.rotation.toFixed(5)},${this.emitter.active}`;
      }
      if (this.receiver) {
        sig += `|R:${this.receiver.position.x.toFixed(2)},${this.receiver.position.y.toFixed(2)},${this.receiver.orientationAngle.toFixed(5)},${this.receiver.angularTolerance},${this.receiver.cellSize}`;
      }
      for (let i = 0; i < this.bumpers.length; i++) {
        const b = this.bumpers[i];
        sig += `|B${i}:${b.position.x.toFixed(2)},${b.position.y.toFixed(2)},${b.width.toFixed(2)},${b.height.toFixed(2)},${b.rotation.toFixed(3)}`;
      }
      for (let i = 0; i < this.anodes.length; i++) {
        const a = this.anodes[i];
        sig += `|A${i}:${a.position.x.toFixed(2)},${a.position.y.toFixed(2)},${a.radius.toFixed(2)}`;
      }
      return sig;
    }

    initializeLaser() {
      const ns = global.LaserViaduct || {};
      if (!ns.LaserBeam || !this.emitter) {
        this.laser = null;
        this.deactivateReceiver();
        return;
      }

      if (!this.laser) {
        this.laser = new ns.LaserBeam(this.config);
      }

      this.retraceLaser();
    }

    setEmitterDirection(direction, immediate) {
      if (!this.emitter) return false;
      this.emitter.setDirection(direction, immediate);
      this.retraceLaser();
      return true;
    }

    containsPoint(x, y, padding) {
      if (!this.emitter || typeof this.emitter.containsPoint !== 'function') {
        return false;
      }
      const pad =
        typeof padding === 'number'
          ? padding
          : ((this.config.INTERACTION && this.config.INTERACTION.EMITTER_HIT_PADDING) || 8);
      return this.emitter.containsPoint(x, y, pad);
    }

    setAudioManager(audioManager) {
      this.audioManager = audioManager || null;
    }

    playSound(type, opts) {
      if (this.audioManager && typeof this.audioManager.playSound === 'function') {
        return this.audioManager.playSound(type, opts);
      }
      return false;
    }

    setTutorialActionHandler(handler) {
      this.tutorialActionHandler = typeof handler === 'function' ? handler : null;
    }

    emitTutorialAction(actionName, meta) {
      if (typeof this.tutorialActionHandler === 'function') {
        this.tutorialActionHandler(actionName, meta || {});
      }
    }

    setTutorialGuidance(guidance) {
      if (!guidance || typeof guidance !== 'object') {
        this.tutorialGuidance.active = false;
        this.tutorialGuidance.paused = false;
        this.tutorialGuidance.focusTarget = 'none';
        this.tutorialGuidance.focusPulse = 0;
        this.tutorialGuidance.stepNumber = 0;
        return;
      }
      this.tutorialGuidance.active = Boolean(guidance.active);
      this.tutorialGuidance.paused = Boolean(guidance.paused);
      this.tutorialGuidance.focusTarget = String(guidance.focusTarget || 'none');
      this.tutorialGuidance.focusPulse =
        typeof guidance.focusPulse === 'number' ? guidance.focusPulse : 0;
      this.tutorialGuidance.stepNumber =
        typeof guidance.stepNumber === 'number' ? guidance.stepNumber : 0;
    }

    selectEmitter() {
      if (this.isInputLocked() || !this.emitter) return false;
      const alreadySelected = Boolean(this.emitter.isSelected);
      this.cancelDrag();
      this.clearSelection();
      this.emitter.isSelected = true;
      if (!alreadySelected) {
        this.playSound('emitter_select');
      }
      return true;
    }

    deselectEmitter() {
      if (!this.emitter) return false;
      const wasSelected = Boolean(this.emitter.isSelected);
      this.emitter.isSelected = false;
      return wasSelected;
    }

    isEmitterSelected() {
      return Boolean(this.emitter && this.emitter.isSelected);
    }

    rotateSelectedEmitter(deltaDeg, immediate) {
      if (
        this.isInputLocked() ||
        !this.isEmitterSelected() ||
        this.dragState.active
      ) {
        return false;
      }
      if (this.emitter.rotateBy(deltaDeg, immediate)) {
        const nozzle = this.emitter.getNozzlePosition();
        const dir = this.emitter.getDirectionVector();
        if (this.effectsManager) {
          this.effectsManager.spawnEmitterFlash(nozzle.x, nozzle.y, dir);
        }
        this.playSound('emitter_rotate', { angleDeg: this.emitter.getAngleDeg() });
        this.spawnPlacementEffect(
          this.emitter.position.x,
          this.emitter.position.y
        );
        this.retraceLaser();
        this.emitTutorialAction('emitter_rotate', {
          direction: this.emitter.getDirectionName(),
        });
        return true;
      }
      return false;
    }

    alignSelectedEmitter(direction, immediate) {
      if (
        this.isInputLocked() ||
        !this.isEmitterSelected() ||
        this.dragState.active
      ) {
        return false;
      }
      if (this.emitter.alignToDirection(direction, immediate)) {
        const nozzle = this.emitter.getNozzlePosition();
        const dir = this.emitter.getDirectionVector();
        if (this.effectsManager) {
          this.effectsManager.spawnEmitterFlash(nozzle.x, nozzle.y, dir);
        }
        this.playSound('emitter_rotate', { angleDeg: this.emitter.getAngleDeg() });
        this.spawnPlacementEffect(
          this.emitter.position.x,
          this.emitter.position.y
        );
        this.retraceLaser();
        this.emitTutorialAction('emitter_rotate', {
          direction: this.emitter.getDirectionName(),
        });
        return true;
      }
      return false;
    }

    resolveArrowDirectionName(ax, ay) {
      if (ax === 0 && ay < 0) return 'UP';
      if (ax > 0 && ay < 0) return 'UP_RIGHT';
      if (ax > 0 && ay === 0) return 'RIGHT';
      if (ax > 0 && ay > 0) return 'DOWN_RIGHT';
      if (ax === 0 && ay > 0) return 'DOWN';
      if (ax < 0 && ay > 0) return 'DOWN_LEFT';
      if (ax < 0 && ay === 0) return 'LEFT';
      if (ax < 0 && ay < 0) return 'UP_LEFT';
      return null;
    }

    getEmitterSummary() {
      if (!this.emitter) {
        return {
          selected: false,
          direction: 'RIGHT',
          angleDeg: 0,
          active: false,
        };
      }
      return {
        selected: Boolean(this.emitter.isSelected),
        direction:
          typeof this.emitter.getDirectionName === 'function'
            ? this.emitter.getDirectionName()
            : 'RIGHT',
        angleDeg:
          typeof this.emitter.getAngleDeg === 'function'
            ? this.emitter.getAngleDeg()
            : 0,
        active: Boolean(this.emitter.active),
      };
    }

    syncLaserToEmitter() {
      if (!this.laser || !this.emitter) return;
      const nozzle = this.emitter.getNozzlePosition();
      const dir = this.emitter.getDirectionVector();
      this.laser.initialize({
        origin: nozzle,
        direction: dir,
        color: this.emitter.color,
        active: this.emitter.active,
      });
    }

    retraceLaser() {
      if (!this.laser) return;
      this.syncLaserToEmitter();
      this.laser.trace(this.bumpers, this.boardBounds);
      this.lastGeometrySignature = this.computeGeometrySignature();
      const wasSuppressed = this.suppressInitialReflectionFx;
      let spawnedReflections = 0;

      if (this.effectsManager) {
        if (wasSuppressed) {
          // Record initial reflection vertices without spawning initial spark bursts
          this.effectsManager.syncReflections(this.laser.segments, true, true);
        } else {
          spawnedReflections = this.effectsManager.syncReflections(this.laser.segments, false, false);
        }
      }

      if (!wasSuppressed) {
        if (!this.wasLaserActive && this.laser.active) {
          this.playSound('laser_activate');
        }
        if (spawnedReflections > 0) {
          this.playSound('laser_reflection');
        }
      }
      this.wasLaserActive = Boolean(this.laser.active);
      this.suppressInitialReflectionFx = false;

      this.updateReceiverState();
      this.updateAnodeExposure();
    }

    /* =========================================================
       Receiver Detection & Activation (Phase 06)
       ========================================================= */
    checkReceiverIntersection() {
      if (!this.laser || !this.receiver) return null;
      const ns = global.LaserViaduct || {};
      const fn =
        ns.ReceiverSystem && ns.ReceiverSystem.checkReceiverIntersection;
      if (typeof fn === 'function') {
        return fn(this.laser.segments, this.receiver);
      }
      return null;
    }

    validateReceiverEntry(intersection) {
      if (!this.receiver || !intersection) {
        return { valid: false, reason: 'NO_INTERSECTION', angleDeg: Infinity };
      }
      const ns = global.LaserViaduct || {};
      const fn = ns.ReceiverSystem && ns.ReceiverSystem.validateReceiverEntry;
      if (typeof fn === 'function') {
        return fn(intersection, this.receiver);
      }
      return { valid: false, reason: 'MISSING_VALIDATOR', angleDeg: Infinity };
    }

    activateReceiver(hitInfo) {
      if (!this.receiver) return false;
      this.receiver.activateReceiver(hitInfo);
      return true;
    }

    deactivateReceiver() {
      if (!this.receiver) return false;
      this.receiver.deactivateReceiver();
      return true;
    }

    resetReceiver() {
      if (!this.receiver) return false;
      this.receiver.resetReceiver();
      return true;
    }

    isReceiverConnected() {
      return Boolean(this.receiver && this.receiver.isConnected && this.receiver.active);
    }

    updateReceiverState() {
      if (!this.receiver) return false;
      const wasConnected = Boolean(this.receiver.isConnected);
      const intersection = this.checkReceiverIntersection();
      if (intersection) {
        const entry = this.validateReceiverEntry(intersection);
        if (entry && entry.valid) {
          this.activateReceiver(intersection);
          if (!wasConnected && this.isInitialized) {
            this.playSound('receiver_activate');
          }
          this.emitTutorialAction('receiver_connected', {
            connected: true,
            fresh: !wasConnected,
          });
          return true;
        }
        this.deactivateReceiver();
        if (wasConnected && this.isInitialized) {
          this.playSound('laser_disconnect');
        }
        if (typeof this.receiver.setRejectedState === 'function') {
          this.receiver.setRejectedState(true, entry ? entry.reason : 'INVALID_DIRECTION');
        }
        return false;
      }

      // Check outer housing graze for visual rejected-entry feedback only
      this.deactivateReceiver();
      if (wasConnected && this.isInitialized) {
        this.playSound('laser_disconnect');
      }
      let housingHit = false;
      if (this.laser && Array.isArray(this.laser.segments) && this.receiver.position) {
        const ns = global.LaserViaduct || {};
        const segCircle = ns.ReceiverSystem && ns.ReceiverSystem.intersectSegmentCircle;
        if (typeof segCircle === 'function') {
          const hr =
            typeof this.receiver.getHousingRadius === 'function'
              ? this.receiver.getHousingRadius()
              : (this.receiver.cellSize || 64) * 0.34;
          for (let i = 0; i < this.laser.segments.length; i++) {
            const s = this.laser.segments[i];
            if (
              s &&
              segCircle(
                s.startX,
                s.startY,
                s.endX,
                s.endY,
                this.receiver.position.x,
                this.receiver.position.y,
                hr
              )
            ) {
              housingHit = true;
              break;
            }
          }
        }
      }
      if (typeof this.receiver.setRejectedState === 'function') {
        this.receiver.setRejectedState(housingHit, housingHit ? 'OUTER_HOUSING_BLOCKED' : '');
      }
      return false;
    }

    isReceiverConnectionValid() {
      if (!this.receiver || !this.laser) return false;
      const intersection = this.checkReceiverIntersection();
      if (!intersection) return false;
      const entry = this.validateReceiverEntry(intersection);
      return Boolean(entry && entry.valid);
    }

    /* =========================================================
       Puzzle Completion, Scoring & Success Sequence (Phase 07)
       ========================================================= */
    setCompletionCallback(callback) {
      this.onCompletionSequenceFinished =
        typeof callback === 'function' ? callback : null;
    }

    setThermalFailureCallback(callback) {
      this.onThermalFailure = typeof callback === 'function' ? callback : null;
    }

    setGameplayActive(active) {
      this.gameplayActive = Boolean(active);
      if (this.effectsManager) {
        this.effectsManager.setPaused(!this.gameplayActive);
      }
      if (!this.gameplayActive) {
        this.cancelDrag();
      }
    }

    isGameplayActive() {
      return Boolean(this.isInitialized && this.gameplayActive && !this.isInputLocked());
    }

    isInputLocked() {
      return Boolean(
        this.completionState.levelCompleted ||
        this.completionState.completionTriggered ||
        this.thermalState.overheated ||
        this.thermalState.failureTriggered
      );
    }

    /* =========================================================
       Thermal Hazard & Exposure Detection (Phase 09)
       ========================================================= */
    updateAnodeExposure() {
      const ns = global.LaserViaduct || {};
      const checkHit = ns.ThermalSystem && ns.ThermalSystem.checkAnodeIntersection;
      const disabled =
        !this.laser ||
        !this.laser.active ||
        this.thermalState.overheated ||
        this.completionState.levelCompleted;

      let anyExposed = false;
      for (let i = 0; i < this.anodes.length; i++) {
        const anode = this.anodes[i];
        if (!anode) continue;
        if (disabled || typeof checkHit !== 'function') {
          anode.setHeatExposure(0);
          continue;
        }
        const hit = checkHit(this.laser.segments, anode);
        const exp = hit ? hit.exposure : 0;
        if (exp > 0) {
          anyExposed = true;
        }
        anode.setHeatExposure(exp);
      }

      if (anyExposed && !this.hadAnyExposedAnode && this.isInitialized && !this.suppressInitialReflectionFx) {
        this.playSound('anode_heating');
      }
      this.hadAnyExposedAnode = anyExposed;
    }

    updateThermalState(deltaTime) {
      if (!this.isInitialized) return false;
      const thermalCfg = (this.config && this.config.THERMAL) || {};
      const ambientTemp =
        typeof thermalCfg.AMBIENT_TEMPERATURE === 'number'
          ? thermalCfg.AMBIENT_TEMPERATURE
          : 22;
      const maxTemp =
        typeof thermalCfg.MAX_TEMPERATURE === 'number'
          ? thermalCfg.MAX_TEMPERATURE
          : 100;

      if (this.anodes.length === 0) {
        this.thermalState.temperature = ambientTemp;
        this.thermalState.maxTemperature = maxTemp;
        this.thermalState.status = 'NORMAL';
        this.thermalState.progress = 0;
        return false;
      }

      if (this.completionState.levelCompleted || this.completionState.completionTriggered) {
        return false;
      }

      if (this.thermalState.failureTriggered) {
        return true;
      }

      let peakTemp = ambientTemp;
      let peakMax = maxTemp;
      let peakProgress = 0;
      let worstStatus = 'NORMAL';
      let overheatedAnode = null;
      const rank = { NORMAL: 0, WARNING: 1, CRITICAL: 2, OVERHEATED: 3 };

      for (let i = 0; i < this.anodes.length; i++) {
        const anode = this.anodes[i];
        if (!anode) continue;
        anode.updateTemperature(deltaTime);
        if (anode.temperature >= peakTemp) {
          peakTemp = anode.temperature;
          peakMax = anode.maxTemperature;
          peakProgress = anode.cooldownProgress;
        }
        if ((rank[anode.thermalState] || 0) > (rank[worstStatus] || 0)) {
          worstStatus = anode.thermalState;
        }
        if (anode.isOverheated && !overheatedAnode) {
          overheatedAnode = anode;
        }
      }

      const prevStatus = this.lastAudioThermalStatus || 'NORMAL';
      this.thermalState.temperature = peakTemp;
      this.thermalState.maxTemperature = peakMax;
      this.thermalState.progress = peakProgress;
      this.thermalState.status = worstStatus;
      this.lastAudioThermalStatus = worstStatus;

      if (worstStatus !== prevStatus && (rank[worstStatus] || 0) > (rank[prevStatus] || 0)) {
        if (worstStatus === 'WARNING') {
          this.playSound('anode_warning');
        } else if (worstStatus === 'CRITICAL') {
          this.playSound('anode_critical');
        }
      }

      if (overheatedAnode && !this.thermalState.failureTriggered) {
        this.triggerThermalFailure(overheatedAnode);
        return true;
      }

      return false;
    }

    triggerThermalFailure(anode) {
      if (this.thermalState.failureTriggered || this.completionState.levelCompleted) {
        return false;
      }
      const target = anode || this.anodes.find((a) => a && a.isOverheated) || this.anodes[0] || null;
      this.thermalState.overheated = true;
      this.thermalState.failureTriggered = true;
      this.thermalState.failedAnode = target;
      this.thermalState.status = 'OVERHEATED';
      this.thermalState.progress = 1;

      if (target && target.position) {
        const colStr = String(target.position.col).padStart(2, '0');
        const rowStr = String(target.position.row).padStart(2, '0');
        const limit = Math.round(target.overheatThreshold || 100);
        this.thermalState.temperature = target.temperature;
        this.thermalState.maxTemperature = target.maxTemperature;
        this.thermalState.failureReason =
          `Glass Anode at [${colStr}, ${rowStr}] exceeded ${limit}°C thermal limit. Reroute the beam away from sensitive anodes.`;
      } else {
        this.thermalState.failureReason =
          'Glass Anode exceeded thermal safety limit. Reroute the laser beam.';
      }

      // Stop laser operation safely and lock bumper manipulation
      if (this.emitter) {
        this.emitter.active = false;
      }
      if (this.laser) {
        this.laser.active = false;
        this.laser.reset();
      }
      this.deactivateReceiver();
      this.cancelDrag();
      this.clearSelection();
      this.deselectEmitter();
      if (this.emitter) {
        this.emitter.isHovered = false;
      }
      if (this.hoveredBumper) {
        this.hoveredBumper.isHovered = false;
        this.hoveredBumper = null;
      }
      this.hoveredCell.active = false;

      if (typeof this.onThermalFailure === 'function') {
        this.onThermalFailure(this.getThermalSummary());
      }
      this.playSound('overheat_failure');
      return true;
    }

    resetThermalState() {
      const thermalCfg = (this.config && this.config.THERMAL) || {};
      const ambientTemp =
        typeof thermalCfg.AMBIENT_TEMPERATURE === 'number'
          ? thermalCfg.AMBIENT_TEMPERATURE
          : 22;
      const maxTemp =
        typeof thermalCfg.MAX_TEMPERATURE === 'number'
          ? thermalCfg.MAX_TEMPERATURE
          : 100;

      for (let i = 0; i < this.anodes.length; i++) {
        if (this.anodes[i] && typeof this.anodes[i].resetTemperature === 'function') {
          this.anodes[i].resetTemperature();
        }
      }
      if (this.emitter) {
        this.emitter.active = true;
      }
      if (this.laser) {
        this.laser.active = true;
      }

      this.thermalState.overheated = false;
      this.thermalState.failureTriggered = false;
      this.thermalState.failedAnode = null;
      this.thermalState.failureReason = '';
      this.thermalState.temperature = ambientTemp;
      this.thermalState.maxTemperature = maxTemp;
      this.thermalState.status = 'NORMAL';
      this.thermalState.progress = 0;
      this.hadAnyExposedAnode = false;
      this.lastAudioThermalStatus = 'NORMAL';
    }

    getThermalSummary() {
      return {
        overheated: this.thermalState.overheated,
        failureTriggered: this.thermalState.failureTriggered,
        failureReason: this.thermalState.failureReason,
        temperature: this.thermalState.temperature,
        maxTemperature: this.thermalState.maxTemperature,
        status: this.thermalState.status,
        progress: this.thermalState.progress,
      };
    }

    calculateScore(includeBonus) {
      const scoreCfg = (this.config && this.config.SCORING) || {};
      return calculateCompletionScore(
        {
          successfulMoves: this.scoreState.successfulMoves,
          successfulRotations: this.scoreState.successfulRotations,
        },
        {
          INITIAL_SCORE: this.scoreState.initialScore,
          MOVE_POINTS: scoreCfg.MOVE_POINTS,
          ROTATION_POINTS: scoreCfg.ROTATION_POINTS,
          COMPLETION_BONUS: scoreCfg.COMPLETION_BONUS,
        },
        Boolean(includeBonus)
      );
    }

    getCompletionSummary() {
      return {
        levelCompleted: this.completionState.levelCompleted,
        completionTriggered: this.completionState.completionTriggered,
        completionTime: this.completionState.completionTime,
        finalScore: this.scoreState.finalScore,
        successfulMoves: this.scoreState.successfulMoves,
        successfulRotations: this.scoreState.successfulRotations,
        score: this.scoreState.currentScore,
      };
    }

    checkLevelCompletion() {
      if (!this.isInitialized || this.isInputLocked()) {
        return false;
      }
      if (!this.receiver || !this.receiver.isConnected || !this.receiver.active) {
        return false;
      }
      return this.isReceiverConnectionValid();
    }

    triggerLevelCompletion() {
      if (this.completionState.completionTriggered || this.completionState.levelCompleted) {
        return false;
      }
      if (!this.checkLevelCompletion()) {
        return false;
      }

      this.completionState.levelCompleted = true;
      this.completionState.completionTriggered = true;
      this.completionState.isConfirming = false;
      this.completionState.completionTime = Number(this.sceneTime.toFixed(3));
      this.completionState.sequenceActive = true;
      this.completionState.sequenceElapsed = 0;
      this.completionState.screenPresented = false;

      // Stop accepting bumper and emitter manipulation immediately
      this.cancelDrag();
      this.clearSelection();
      this.deselectEmitter();
      if (this.emitter) {
        this.emitter.isHovered = false;
      }
      if (this.hoveredBumper) {
        this.hoveredBumper.isHovered = false;
        this.hoveredBumper = null;
      }
      this.hoveredCell.active = false;

      // Award completion score once
      if (!this.scoreState.completionBonusAwarded) {
        this.scoreState.completionBonusAwarded = true;
        this.scoreState.finalScore = this.calculateScore(true);
        this.scoreState.currentScore = this.scoreState.finalScore;
      }

      // Trigger lightweight success sequence
      if (this.laser && typeof this.laser.setSuccessBoost === 'function') {
        this.laser.setSuccessBoost(1);
      }
      if (this.receiver && typeof this.receiver.spawnSuccessBurst === 'function') {
        this.receiver.spawnSuccessBurst();
      }
      this.spawnSuccessEffects();
      this.playSound('level_complete');

      return true;
    }

    resetLevelCompletion() {
      const compCfg = (this.config && this.config.COMPLETION) || {};
      const scoreCfg = (this.config && this.config.SCORING) || {};
      const initialScore =
        typeof scoreCfg.INITIAL_SCORE === 'number' ? scoreCfg.INITIAL_SCORE : 0;

      this.completionState.isConfirming = false;
      this.completionState.confirmationElapsed = 0;
      this.completionState.confirmationDelay =
        typeof compCfg.CONFIRMATION_DELAY === 'number' ? compCfg.CONFIRMATION_DELAY : 0.35;
      this.completionState.levelCompleted = false;
      this.completionState.completionTriggered = false;
      this.completionState.completionTime = 0;
      this.completionState.sequenceActive = false;
      this.completionState.sequenceElapsed = 0;
      this.completionState.sequenceDuration =
        typeof compCfg.SEQUENCE_DURATION === 'number' ? compCfg.SEQUENCE_DURATION : 0.9;
      this.completionState.screenPresented = false;

      this.scoreState.initialScore = initialScore;
      this.scoreState.successfulMoves = 0;
      this.scoreState.successfulRotations = 0;
      this.scoreState.completionBonusAwarded = false;
      this.scoreState.currentScore = initialScore;
      this.scoreState.finalScore = 0;

      this.successParticles.length = 0;
      this.screenGlowAlpha = 0;
      if (this.laser && typeof this.laser.setSuccessBoost === 'function') {
        this.laser.setSuccessBoost(0);
      }
    }

    spawnSuccessEffects() {
      if (!this.receiver) return;
      const { x, y } = this.receiver.position;
      const cs = this.board ? this.board.cellSize : 64;
      const compCfg = (this.config && this.config.COMPLETION) || {};
      this.screenGlowAlpha =
        typeof compCfg.SCREEN_GLOW_ALPHA === 'number' ? compCfg.SCREEN_GLOW_ALPHA : 0.22;

      const count = 18;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.3;
        const speed = cs * (0.45 + Math.random() * 0.75);
        this.successParticles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: 1.5 + Math.random() * 1.8,
          age: 0,
          duration: 0.6 + Math.random() * 0.4,
          isTungsten: i % 4 === 0,
        });
      }
    }

    updateCompletionState(deltaTime) {
      if (!this.isInitialized) return false;
      const dt = Math.max(0, deltaTime || 0);

      if (this.completionState.completionTriggered) {
        if (this.completionState.sequenceActive) {
          this.completionState.sequenceElapsed += dt;
          const progress = Math.min(
            1,
            this.completionState.sequenceDuration > 0
              ? this.completionState.sequenceElapsed / this.completionState.sequenceDuration
              : 1
          );

          const compCfg = (this.config && this.config.COMPLETION) || {};
          const maxGlow =
            typeof compCfg.SCREEN_GLOW_ALPHA === 'number' ? compCfg.SCREEN_GLOW_ALPHA : 0.22;
          // Subtle screen illumination pulse peaking early and settling cleanly
          this.screenGlowAlpha = maxGlow * Math.sin(progress * Math.PI * 0.85 + 0.15);

          if (
            this.completionState.sequenceElapsed >= this.completionState.sequenceDuration &&
            !this.completionState.screenPresented
          ) {
            this.completionState.sequenceActive = false;
            this.completionState.screenPresented = true;
            this.screenGlowAlpha = maxGlow * 0.25;
            if (typeof this.onCompletionSequenceFinished === 'function') {
              this.onCompletionSequenceFinished(this.getCompletionSummary());
            }
          }
        }
        return true;
      }

      if (this.tutorialGuidance && this.tutorialGuidance.active) {
        this.completionState.isConfirming = false;
        this.completionState.confirmationElapsed = 0;
        return false;
      }

      if (this.checkLevelCompletion()) {
        this.completionState.isConfirming = true;
        this.completionState.confirmationElapsed += dt;
        if (
          this.completionState.confirmationElapsed >= this.completionState.confirmationDelay
        ) {
          this.triggerLevelCompletion();
          return true;
        }
      } else {
        this.completionState.isConfirming = false;
        this.completionState.confirmationElapsed = 0;
      }

      return false;
    }

    updateLaser(deltaTime) {
      if (!this.laser) return;

      const currentSignature = this.computeGeometrySignature();
      if (currentSignature !== this.lastGeometrySignature) {
        this.retraceLaser();
      }

      this.laser.update(deltaTime);
    }

    renderLaser(ctx) {
      if (this.laser) {
        this.laser.render(ctx);
      }
    }

    resetLaser() {
      if (!this.laser) {
        this.initializeLaser();
        return;
      }
      this.laser.reset();
      this.retraceLaser();
    }

    /* =========================================================
       Bumper Selection, Locking, Dragging, Rotation & Preview
       ========================================================= */
    findBumperAtPoint(x, y) {
      const pad =
        (this.config.INTERACTION && this.config.INTERACTION.BUMPER_HIT_PADDING) || 8;
      for (let i = this.bumpers.length - 1; i >= 0; i--) {
        const bumper = this.bumpers[i];
        if (bumper.containsPoint(x, y, pad)) {
          return bumper;
        }
      }
      return null;
    }

    setBumperFeedback(reason, message) {
      const dur =
        (this.config.INTERACTION && this.config.INTERACTION.BUMPER_FEEDBACK_DURATION) || 1.8;
      this.bumperFeedback.reason = reason ? String(reason) : 'INVALID';
      this.bumperFeedback.message = message ? String(message) : this.bumperFeedback.reason;
      this.bumperFeedback.timer = dur;
    }

    clearBumperFeedback() {
      this.bumperFeedback.reason = '';
      this.bumperFeedback.message = '';
      this.bumperFeedback.timer = 0;
    }

    selectBumper(bumper) {
      if (this.isInputLocked()) return false;
      const isNewSelection = this.selectedBumper !== bumper;
      this.deselectEmitter();
      if (this.selectedBumper && this.selectedBumper !== bumper) {
        this.selectedBumper.isSelected = false;
      }
      if (bumper) {
        if (isNewSelection) {
          this.clearBumperFeedback();
          if (bumper.isMovable() && !(typeof bumper.isLocked === 'function' && bumper.isLocked())) {
            this.playSound('bumper_select');
          }
        }
        bumper.isSelected = true;
        this.selectedBumper = bumper;
        return true;
      }
      this.selectedBumper = null;
      this.clearBumperFeedback();
      return false;
    }

    clearSelection() {
      if (this.selectedBumper) {
        this.selectedBumper.isSelected = false;
        this.selectedBumper = null;
      }
      this.clearBumperFeedback();
    }

    validateBumperMove(bumper, col, row) {
      if (!bumper || !this.board) {
        return { valid: false, reason: 'INVALID_BOARD' };
      }
      if (
        (typeof bumper.isLocked === 'function' && bumper.isLocked()) ||
        (typeof bumper.isMovable === 'function' && !bumper.isMovable())
      ) {
        return { valid: false, reason: 'LOCKED' };
      }
      const ns = global.LaserViaduct || {};
      const validate = ns.EntityHelpers && ns.EntityHelpers.validateBumperPlacement;
      if (typeof validate !== 'function') {
        return { valid: false, reason: 'MISSING_VALIDATOR' };
      }
      return validate(
        col,
        row,
        bumper,
        this.board,
        this.emitter,
        this.receiver,
        this.bumpers,
        this.anodes
      );
    }

    moveBumperTo(bumper, targetCol, targetRow) {
      if (this.isInputLocked() || !bumper || !this.board) {
        return { valid: false, moved: false, reason: 'INPUT_LOCKED' };
      }

      const prevCol = bumper.position.col;
      const prevRow = bumper.position.row;
      const result = this.validateBumperMove(bumper, targetCol, targetRow);

      if (!result.valid) {
        bumper.position.col = prevCol;
        bumper.position.row = prevRow;
        bumper.syncScreenPosition(this.board);
        if (typeof bumper.triggerInvalidFeedback === 'function') {
          bumper.triggerInvalidFeedback(result.reason);
        }
        const label = bumper.id || 'BUMPER';
        this.setBumperFeedback(
          result.reason,
          `${label} ${result.reason.replace(/_/g, ' ')} // RESTORED`
        );
        this.playSound('bumper_invalid');
        return { valid: false, moved: false, reason: result.reason };
      }

      if (targetCol === prevCol && targetRow === prevRow) {
        this.clearBumperFeedback();
        return { valid: true, moved: false, reason: 'UNCHANGED' };
      }

      bumper.position.col = targetCol;
      bumper.position.row = targetRow;
      bumper.syncScreenPosition(this.board);
      this.scoreState.successfulMoves += 1;
      this.scoreState.currentScore = this.calculateScore(false);
      this.clearBumperFeedback();
      this.playSound('bumper_rotate');
      this.spawnPlacementEffect(bumper.position.x, bumper.position.y);
      this.retraceLaser();
      this.emitTutorialAction('bumper_move', {
        valid: true,
        bumperId: bumper.id,
        col: targetCol,
        row: targetRow,
      });
      return { valid: true, moved: true, reason: 'VALID' };
    }

    beginDrag(bumper, pointerX, pointerY) {
      if (this.isInputLocked() || !bumper) return false;

      this.selectBumper(bumper);
      if (!bumper.isMovable() || (typeof bumper.isLocked === 'function' && bumper.isLocked())) {
        if (typeof bumper.triggerInvalidFeedback === 'function') {
          bumper.triggerInvalidFeedback('LOCKED');
        }
        this.setBumperFeedback('LOCKED', `${bumper.id || 'BUMPER'} LOCKED // FIXED MOUNT`);
        return false;
      }

      bumper.isDragSource = true;

      this.dragState.active = true;
      this.dragState.bumper = bumper;
      this.dragState.originCol = bumper.position.col;
      this.dragState.originRow = bumper.position.row;
      this.dragState.offsetX = pointerX - bumper.position.x;
      this.dragState.offsetY = pointerY - bumper.position.y;
      this.dragState.previewX = bumper.position.x;
      this.dragState.previewY = bumper.position.y;
      this.dragState.targetCol = bumper.position.col;
      this.dragState.targetRow = bumper.position.row;
      this.dragState.snapX = bumper.position.x;
      this.dragState.snapY = bumper.position.y;
      this.dragState.isValid = true;
      this.dragState.reason = 'VALID';
      return true;
    }

    updateDrag(pointerX, pointerY) {
      if (!this.dragState.active || !this.dragState.bumper || !this.board) return;

      const previewX = pointerX - this.dragState.offsetX;
      const previewY = pointerY - this.dragState.offsetY;
      this.dragState.previewX = previewX;
      this.dragState.previewY = previewY;

      const hit = this.board.screenToGrid(previewX, previewY);
      this.dragState.targetCol = hit.col;
      this.dragState.targetRow = hit.row;

      if (!hit.inside) {
        this.dragState.isValid = false;
        this.dragState.reason = 'OUT_OF_BOUNDS';
        return;
      }

      const snapCoords = this.board.gridToScreen(hit.col, hit.row);
      this.dragState.snapX = snapCoords.centerX;
      this.dragState.snapY = snapCoords.centerY;

      const result = this.validateBumperMove(this.dragState.bumper, hit.col, hit.row);
      this.dragState.isValid = result.valid;
      this.dragState.reason = result.reason;
    }

    commitDrag() {
      if (!this.dragState.active || !this.dragState.bumper) return false;

      const bumper = this.dragState.bumper;
      const moved =
        this.dragState.targetCol !== this.dragState.originCol ||
        this.dragState.targetRow !== this.dragState.originRow;
      let committed = false;

      if (this.dragState.isValid && moved) {
        const res = this.moveBumperTo(
          bumper,
          this.dragState.targetCol,
          this.dragState.targetRow
        );
        committed = Boolean(res.moved);
      } else if (!this.dragState.isValid) {
        // Restore previous valid cell on invalid drop and surface clear feedback
        bumper.position.col = this.dragState.originCol;
        bumper.position.row = this.dragState.originRow;
        bumper.syncScreenPosition(this.board);
        const reason = this.dragState.reason || 'INVALID';
        if (typeof bumper.triggerInvalidFeedback === 'function') {
          bumper.triggerInvalidFeedback(reason);
        }
        this.setBumperFeedback(
          reason,
          `${bumper.id || 'BUMPER'} ${reason.replace(/_/g, ' ')} // RESTORED`
        );
        this.playSound('bumper_invalid');
      }

      bumper.isDragSource = false;
      this.dragState.active = false;
      this.dragState.bumper = null;
      return committed;
    }

    cancelDrag() {
      if (!this.dragState.active) return;
      if (this.dragState.bumper) {
        this.dragState.bumper.position.col = this.dragState.originCol;
        this.dragState.bumper.position.row = this.dragState.originRow;
        if (this.board) {
          this.dragState.bumper.syncScreenPosition(this.board);
        }
        this.dragState.bumper.isDragSource = false;
      }
      this.dragState.active = false;
      this.dragState.bumper = null;
    }

    rotateSelectedBumper(deltaDeg, immediate) {
      if (this.isInputLocked() || !this.selectedBumper || this.dragState.active) {
        return false;
      }
      const locked =
        typeof this.selectedBumper.isLocked === 'function'
          ? this.selectedBumper.isLocked()
          : !this.selectedBumper.isMovable();
      if (locked || !this.selectedBumper.isMovable()) {
        if (typeof this.selectedBumper.triggerInvalidFeedback === 'function') {
          this.selectedBumper.triggerInvalidFeedback('LOCKED');
        }
        this.setBumperFeedback(
          'LOCKED',
          `${this.selectedBumper.id || 'BUMPER'} LOCKED // ROTATION DISABLED`
        );
        this.playSound('bumper_invalid');
        return false;
      }
      if (this.selectedBumper.rotateBy(deltaDeg, immediate)) {
        this.scoreState.successfulRotations += 1;
        this.scoreState.currentScore = this.calculateScore(false);
        this.clearBumperFeedback();
        this.playSound('bumper_rotate');
        this.spawnPlacementEffect(
          this.selectedBumper.position.x,
          this.selectedBumper.position.y
        );
        this.retraceLaser();
        this.emitTutorialAction('bumper_rotate', {
          valid: true,
          locked: false,
          bumperId: this.selectedBumper.id,
          rotation: this.selectedBumper.rotation,
        });
        return true;
      }
      return false;
    }

    getBumperReflectionPreview(bumperOverride, candidateCoords) {
      const target =
        bumperOverride ||
        (this.dragState.active && this.dragState.bumper
          ? this.dragState.bumper
          : this.selectedBumper);
      if (!target || !this.isInitialized || this.isInputLocked()) {
        return null;
      }

      const cs = (this.board && this.board.cellSize) || target.cellSize || 64;
      const maxLenCells =
        (this.config.INTERACTION && this.config.INTERACTION.REFLECTION_PREVIEW_LENGTH_CELLS) ||
        3.0;
      const defaultLen = cs * maxLenCells;
      const rad = ((target.rotation || 0) * Math.PI) / 180;
      const mirrorAxisDir = { x: Math.cos(rad), y: Math.sin(rad) };
      const normalDir = { x: -Math.sin(rad), y: Math.cos(rad) };
      const isLocked =
        typeof target.isLocked === 'function' ? target.isLocked() : !target.isMovable();

      const useCandidate =
        Boolean(candidateCoords) ||
        (this.dragState.active && this.dragState.bumper === target);
      const candValid = candidateCoords
        ? candidateCoords.isValid !== false
        : (!this.dragState.active || this.dragState.isValid);
      const originX = candidateCoords
        ? candidateCoords.x
        : (this.dragState.active && this.dragState.bumper === target
            ? (this.dragState.isValid ? this.dragState.snapX : this.dragState.previewX)
            : target.position.x);
      const originY = candidateCoords
        ? candidateCoords.y
        : (this.dragState.active && this.dragState.bumper === target
            ? (this.dragState.isValid ? this.dragState.snapY : this.dragState.previewY)
            : target.position.y);

      const cacheKey =
        `${target.id || 'B'}|${originX.toFixed(1)},${originY.toFixed(1)}|` +
        `${Math.round(target.rotation || 0)}|${useCandidate ? 1 : 0}|${candValid ? 1 : 0}|` +
        `${this.lastGeometrySignature}`;
      if (this._reflectionPreviewCache.key === cacheKey && this._reflectionPreviewCache.value) {
        return this._reflectionPreviewCache.value;
      }

      const basePreview = {
        active: true,
        bumper: target,
        id: target.id || 'BUMPER',
        angleDeg: Math.round(target.rotation || 0),
        isLocked,
        isDragging: Boolean(useCandidate),
        isValidPlacement: Boolean(candValid),
        origin: { x: originX, y: originY },
        mirrorAxisDir,
        normalDir,
        hasBeamHit: false,
        hitPoint: null,
        incomingDir: null,
        hitNormal: null,
        outgoingDir: null,
        outgoingAngleDeg: null,
        previewLength: defaultLen,
      };

      if (!this.laser || !this.laser.active || (useCandidate && !candValid)) {
        return basePreview;
      }

      const ns = global.LaserViaduct || {};
      const laserMath = ns.LaserMath;
      let segments = this.laser.segments;
      let matchTarget = target;

      if (useCandidate && this.previewLaser && this.emitter) {
        const shadowBumper = {
          position: { x: originX, y: originY },
          width: target.width,
          height: target.height,
          rotation: target.rotation,
        };
        const shadowList = this._shadowBumpers;
        shadowList.length = this.bumpers.length;
        for (let i = 0; i < this.bumpers.length; i++) {
          shadowList[i] = this.bumpers[i] === target ? shadowBumper : this.bumpers[i];
        }
        this.previewLaser.initialize({
          origin: this.emitter.getNozzlePosition(),
          direction: this.emitter.getDirectionVector(),
          active: true,
        });
        segments = this.previewLaser.trace(shadowList, this.boardBounds);
        matchTarget = shadowBumper;
      }

      if (Array.isArray(segments)) {
        for (let i = 0; i < segments.length; i++) {
          const seg = segments[i];
          if (seg && seg.reflected && seg.hitBumper === matchTarget && seg.hitNormal && seg.hitPoint) {
            const dx = seg.endX - seg.startX;
            const dy = seg.endY - seg.startY;
            const dLen = Math.hypot(dx, dy) || 1;
            const incomingDir = { x: dx / dLen, y: dy / dLen };
            const hitNormal = { x: seg.hitNormal.x, y: seg.hitNormal.y };
            const outgoingDir =
              laserMath && typeof laserMath.reflectVector === 'function'
                ? laserMath.reflectVector(incomingDir.x, incomingDir.y, hitNormal.x, hitNormal.y)
                : this.computeReflectedVector(incomingDir, hitNormal);
            const nextSeg = segments[i + 1];
            const previewLen =
              nextSeg && typeof nextSeg.length === 'number'
                ? Math.min(nextSeg.length, defaultLen)
                : defaultLen;
            const outRawDeg = (Math.atan2(outgoingDir.y, outgoingDir.x) * 180) / Math.PI;
            const outNormDeg = Math.round(((outRawDeg % 360) + 360) % 360) % 360;

            basePreview.hasBeamHit = true;
            basePreview.hitPoint = { x: seg.hitPoint.x, y: seg.hitPoint.y };
            basePreview.incomingDir = incomingDir;
            basePreview.hitNormal = hitNormal;
            basePreview.outgoingDir = outgoingDir;
            basePreview.outgoingAngleDeg = outNormDeg;
            basePreview.previewLength = Math.max(cs * 0.65, previewLen);
            break;
          }
        }
      }

      this._reflectionPreviewCache.key = cacheKey;
      this._reflectionPreviewCache.value = basePreview;
      return basePreview;
    }

    computeReflectedVector(dir, normal) {
      const dot = dir.x * normal.x + dir.y * normal.y;
      const rx = dir.x - 2 * dot * normal.x;
      const ry = dir.y - 2 * dot * normal.y;
      const len = Math.hypot(rx, ry) || 1;
      return { x: rx / len, y: ry / len };
    }

    getBumperSummary() {
      const target =
        this.dragState.active && this.dragState.bumper
          ? this.dragState.bumper
          : this.selectedBumper;
      if (!target) {
        return {
          selected: false,
          id: '',
          angleDeg: 0,
          locked: false,
          placementStatus: 'READY',
          feedbackMessage: '',
          hasReflection: false,
          reflectionAngleDeg: null,
        };
      }

      const locked =
        typeof target.isLocked === 'function' ? target.isLocked() : !target.isMovable();
      let placementStatus = locked ? 'LOCKED' : 'READY';
      let feedbackMessage = '';

      if (this.dragState.active && this.dragState.bumper === target) {
        if (this.dragState.isValid && this.dragState.targetCol >= 0) {
          const cStr = String(this.dragState.targetCol).padStart(2, '0');
          const rStr = String(this.dragState.targetRow).padStart(2, '0');
          placementStatus = `VALID [${cStr},${rStr}]`;
        } else {
          placementStatus = String(this.dragState.reason || 'INVALID').replace(/_/g, ' ');
        }
      } else if (this.bumperFeedback.timer > 0 && this.bumperFeedback.reason) {
        placementStatus = this.bumperFeedback.reason.replace(/_/g, ' ');
        feedbackMessage = this.bumperFeedback.message;
      }

      const preview = this.getBumperReflectionPreview(target);
      return {
        selected: true,
        id: target.id || 'BMP-01',
        angleDeg: Math.round(target.rotation || 0) % 360,
        locked,
        placementStatus,
        feedbackMessage,
        hasReflection: Boolean(preview && preview.hasBeamHit),
        reflectionAngleDeg: preview ? preview.outgoingAngleDeg : null,
      };
    }

    spawnPlacementEffect(x, y) {
      const ns = global.LaserViaduct || {};
      if (!ns.PlacementEffect || !this.board) return;
      this.effects.push(
        new ns.PlacementEffect(x, y, this.board.cellSize * 0.42, '34, 211, 238')
      );
    }

    handleEscape() {
      if (this.dragState.active) {
        this.cancelDrag();
        this.clearSelection();
        return true;
      }
      if (this.selectedBumper) {
        this.clearSelection();
        return true;
      }
      if (this.isEmitterSelected()) {
        this.deselectEmitter();
        return true;
      }
      return false;
    }

    handlePointerInteraction(inputManager) {
      if (!inputManager || !this.board) return;

      if (this.isInputLocked()) {
        this.cancelDrag();
        this.clearSelection();
        this.deselectEmitter();
        if (this.emitter) {
          this.emitter.isHovered = false;
        }
        if (this.hoveredBumper) {
          this.hoveredBumper.isHovered = false;
          this.hoveredBumper = null;
        }
        this.hoveredCell.active = false;
        inputManager.setCursor('default');
        return;
      }

      const pointer = inputManager.getPointer();

      // Update hovered grid cell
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

      const emitterPad =
        (this.config.INTERACTION && this.config.INTERACTION.EMITTER_HIT_PADDING) || 8;

      // Hover state over emitter and bumpers when not actively dragging
      if (!this.dragState.active) {
        const hitEmitter =
          pointer.insideCanvas &&
          this.emitter &&
          this.emitter.containsPoint(pointer.x, pointer.y, emitterPad);

        if (this.emitter) {
          this.emitter.isHovered = Boolean(hitEmitter);
        }

        const hitBumper =
          !hitEmitter && pointer.insideCanvas
            ? this.findBumperAtPoint(pointer.x, pointer.y)
            : null;

        if (this.hoveredBumper && this.hoveredBumper !== hitBumper) {
          this.hoveredBumper.isHovered = false;
        }
        this.hoveredBumper = hitBumper;
        if (hitBumper) {
          hitBumper.isHovered = true;
        }

        if (hitEmitter) {
          inputManager.setCursor('pointer');
        } else if (hitBumper) {
          inputManager.setCursor(hitBumper.isMovable() ? 'grab' : 'not-allowed');
        } else {
          inputManager.setCursor('default');
        }
      }

      // Start selection / drag on primary mouse press (using exact mousedown coordinates)
      if (pointer.justPressed && pointer.button === 0 && pointer.insideCanvas) {
        const pressedEmitter =
          this.emitter &&
          this.emitter.containsPoint(pointer.pressX, pointer.pressY, emitterPad);

        if (pressedEmitter) {
          // Select emitter without starting drag or selecting any overlapping bumper
          this.selectEmitter();
          inputManager.setCursor('pointer');
        } else {
          this.deselectEmitter();
          const hitBumper = this.findBumperAtPoint(pointer.pressX, pointer.pressY);
          if (hitBumper) {
            if (hitBumper.isMovable() && !hitBumper.isLocked()) {
              this.beginDrag(hitBumper, pointer.pressX, pointer.pressY);
              inputManager.setCursor('grabbing');
            } else {
              this.selectBumper(hitBumper);
              if (typeof hitBumper.triggerInvalidFeedback === 'function') {
                hitBumper.triggerInvalidFeedback('LOCKED');
              }
              this.setBumperFeedback(
                'LOCKED',
                `${hitBumper.id || 'BUMPER'} LOCKED // FIXED MOUNT`
              );
              this.playSound('bumper_invalid');
              inputManager.setCursor('not-allowed');
            }
          } else {
            this.clearSelection();
          }
        }
      }

      // Update active drag preview
      if (this.dragState.active && pointer.isDown) {
        this.updateDrag(pointer.x, pointer.y);
        inputManager.setCursor('grabbing');
      }

      // Commit or revert on mouse release
      if (this.dragState.active && (pointer.justReleased || !pointer.isDown)) {
        this.commitDrag();
        inputManager.setCursor(
          this.hoveredBumper && this.hoveredBumper.isMovable() ? 'grab' : 'default'
        );
      }
    }

    handleKeyboardInteraction(inputManager) {
      if (!inputManager || this.dragState.active || this.isInputLocked()) return;

      if (this.isEmitterSelected()) {
        const emitterStep =
          (this.config.INTERACTION &&
            (this.config.INTERACTION.EMITTER_ROTATION_STEP_DEG ||
              this.config.INTERACTION.ROTATION_STEP_DEG)) ||
          45;
        if (inputManager.wasKeyJustPressed('KeyQ')) {
          this.rotateSelectedEmitter(-emitterStep);
        }
        if (inputManager.wasKeyJustPressed('KeyE')) {
          this.rotateSelectedEmitter(emitterStep);
        }

        const anyArrowJustPressed =
          inputManager.wasKeyJustPressed('ArrowUp') ||
          inputManager.wasKeyJustPressed('ArrowDown') ||
          inputManager.wasKeyJustPressed('ArrowLeft') ||
          inputManager.wasKeyJustPressed('ArrowRight');
        if (anyArrowJustPressed) {
          const up =
            inputManager.isKeyDown('ArrowUp') ||
            inputManager.wasKeyJustPressed('ArrowUp');
          const down =
            inputManager.isKeyDown('ArrowDown') ||
            inputManager.wasKeyJustPressed('ArrowDown');
          const left =
            inputManager.isKeyDown('ArrowLeft') ||
            inputManager.wasKeyJustPressed('ArrowLeft');
          const right =
            inputManager.isKeyDown('ArrowRight') ||
            inputManager.wasKeyJustPressed('ArrowRight');
          const ax = (right ? 1 : 0) - (left ? 1 : 0);
          const ay = (down ? 1 : 0) - (up ? 1 : 0);
          if (ax !== 0 || ay !== 0) {
            const targetDir = this.resolveArrowDirectionName(ax, ay);
            if (targetDir) {
              this.alignSelectedEmitter(targetDir);
            }
          }
        }
      }

      if (this.selectedBumper && inputManager.wasKeyJustPressed('KeyR')) {
        const step =
          (this.config.INTERACTION &&
            (this.config.INTERACTION.BUMPER_ROTATION_STEP_DEG ||
              this.config.INTERACTION.ROTATION_STEP_DEG)) ||
          45;
        const delta = inputManager.isShiftDown() ? -step : step;
        this.rotateSelectedBumper(delta);
      }
    }

    handleViewportResize() {
      if (!this.isInitialized || !this.board) return;
      this.board.computeLayoutMetrics();
      this.syncBoardBounds();
      for (let i = 0; i < this.entities.length; i++) {
        if (typeof this.entities[i].syncScreenPosition === 'function') {
          this.entities[i].syncScreenPosition(this.board);
        }
      }
      this.suppressInitialReflectionFx = true;
      this.resetLaser();
    }

    updateGameplay(deltaTime, inputManager) {
      if (!this.isInitialized) return;

      this.sceneTime += deltaTime;
      if (this.bumperFeedback.timer > 0) {
        this.bumperFeedback.timer = Math.max(0, this.bumperFeedback.timer - deltaTime);
        if (this.bumperFeedback.timer === 0) {
          this.bumperFeedback.reason = '';
          this.bumperFeedback.message = '';
        }
      }

      this.handlePointerInteraction(inputManager);
      this.handleKeyboardInteraction(inputManager);

      for (let i = 0; i < this.entities.length; i++) {
        const entity = this.entities[i];
        if (entity && typeof entity.update === 'function') {
          entity.update(deltaTime);
        }
      }

      // Update placement confirmation effects and prune finished ones
      for (let i = this.effects.length - 1; i >= 0; i--) {
        const effect = this.effects[i];
        if (effect && typeof effect.update === 'function') {
          effect.update(deltaTime);
        }
        if (effect && effect.finished) {
          this.effects.splice(i, 1);
        }
      }

      if (this.effectsManager) {
        if (
          this.emitter &&
          this.emitter.active &&
          !this.isInputLocked() &&
          !this.effectsManager.isPaused()
        ) {
          this.nozzleParticleCooldown -= deltaTime;
          if (this.nozzleParticleCooldown <= 0) {
            const nozzle = this.emitter.getNozzlePosition();
            const dir = this.emitter.getDirectionVector();
            this.effectsManager.spawnNozzleParticle(
              nozzle.x,
              nozzle.y,
              dir,
              this.emitter.cellSize
            );
            this.nozzleParticleCooldown = 0.14;
          }
        }
        this.effectsManager.update(deltaTime);
      }

      this.updateLaser(deltaTime);
      this.updateThermalState(deltaTime);
      this.updateCompletionState(deltaTime);

      for (let i = this.successParticles.length - 1; i >= 0; i--) {
        const pt = this.successParticles[i];
        pt.age += deltaTime;
        pt.x += pt.vx * deltaTime;
        pt.y += pt.vy * deltaTime;
        pt.vx *= 0.94;
        pt.vy *= 0.94;
        if (pt.age >= pt.duration) {
          this.successParticles.splice(i, 1);
        }
      }
    }

    renderEnvironment(ctx, settings, elapsedTime) {
      if (!this.isInitialized || !this.board) return;
      this.board.renderBoard(ctx, {
        showGrid: settings ? settings.showGrid : true,
        ambientEffects: settings ? settings.ambientEffects : true,
        hoveredCell: this.dragState.active ? null : this.hoveredCell,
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

      this.renderLaser(ctx);
    }

    renderBumperReflectionPreview(ctx) {
      if (!ctx || !this.isGameplayActive()) return;
      if (this.dragState.active && !this.dragState.isValid) return;

      const preview = this.getBumperReflectionPreview();
      if (!preview || !preview.active) return;

      const cs = (this.board && this.board.cellSize) || 64;

      if (preview.hasBeamHit && preview.hitPoint && preview.outgoingDir) {
        const hx = preview.hitPoint.x;
        const hy = preview.hitPoint.y;
        const ox = preview.outgoingDir.x;
        const oy = preview.outgoingDir.y;
        const len = preview.previewLength || cs * 2.5;
        const ex = hx + ox * len;
        const ey = hy + oy * len;

        ctx.save();

        // Dashed predicted outgoing trajectory ray (violet-cyan tinted, clearly distinct from solid beam)
        const grad = ctx.createLinearGradient(hx, hy, ex, ey);
        grad.addColorStop(0, 'rgba(167, 139, 250, 0.78)');
        grad.addColorStop(0.55, 'rgba(56, 189, 248, 0.45)');
        grad.addColorStop(1, 'rgba(56, 189, 248, 0.04)');

        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.75;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.setLineDash([]);

        // Predicted bounce reticle at reflection point
        ctx.strokeStyle = 'rgba(167, 139, 250, 0.72)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.arc(hx, hy, 5.5, 0, Math.PI * 2);
        ctx.stroke();

        // Directional chevron along predicted outgoing direction
        const arrowDist = Math.min(len * 0.55, cs * 1.15);
        const ax = hx + ox * arrowDist;
        const ay = hy + oy * arrowDist;
        const angle = Math.atan2(oy, ox);
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(angle);
        ctx.strokeStyle = 'rgba(196, 181, 253, 0.9)';
        ctx.lineWidth = 1.75;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(-5, -4);
        ctx.lineTo(2, 0);
        ctx.lineTo(-5, 4);
        ctx.stroke();
        ctx.restore();

        // Subtle predicted outgoing angle tag when dragging to a new valid cell
        if (preview.isDragging && preview.outgoingAngleDeg !== null) {
          ctx.font = '600 9px "JetBrains Mono", Consolas, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillStyle = 'rgba(196, 181, 253, 0.9)';
          ctx.fillText(`OUT ${preview.outgoingAngleDeg}°`, ax, ay - 7);
        }

        ctx.restore();
        return;
      }

      // Subtle mirror normal-axis alignment guide when bumper is selected off-beam
      if (!preview.isDragging && preview.origin && preview.normalDir) {
        const { x, y } = preview.origin;
        const nx = preview.normalDir.x;
        const ny = preview.normalDir.y;
        const span = cs * 0.52;

        ctx.save();
        ctx.strokeStyle = preview.isLocked
          ? 'rgba(245, 158, 11, 0.32)'
          : 'rgba(167, 139, 250, 0.38)';
        ctx.lineWidth = 1.15;
        ctx.setLineDash([3, 4]);
        ctx.beginPath();
        ctx.moveTo(x - nx * span, y - ny * span);
        ctx.lineTo(x + nx * span, y + ny * span);
        ctx.stroke();
        ctx.restore();
      }
    }

    renderTutorialGuidance(ctx) {
      const tut = this.tutorialGuidance;
      if (!tut || !tut.active || tut.paused || !this.isInitialized) return;
      const target = tut.focusTarget;
      if (!target || target === 'none') return;

      const pulse = 0.5 + 0.5 * Math.sin((tut.focusPulse || 0) * 3.4);
      const targets = [];

      if (target === 'emitter' && this.emitter) {
        targets.push({
          x: this.emitter.position.x,
          y: this.emitter.position.y,
          r: (this.emitter.radius || 20) + 12 + pulse * 4,
          color: 'rgba(34, 211, 238, 0.72)',
          label: 'EMITTER',
        });
      } else if (target === 'movable_bumper' || target === 'bumper') {
        const movable = this.bumpers.find(
          (b) => b.isMovable() && (typeof b.isLocked !== 'function' || !b.isLocked())
        );
        if (movable) {
          targets.push({
            x: movable.position.x,
            y: movable.position.y,
            r: ((this.board && this.board.cellSize) || 64) * 0.44 + pulse * 4,
            color: 'rgba(56, 189, 248, 0.72)',
            label: 'MOVABLE BUMPER',
          });
        }
      } else if (target === 'receiver' && this.receiver) {
        targets.push({
          x: this.receiver.position.x,
          y: this.receiver.position.y,
          r: ((this.board && this.board.cellSize) || 64) * 0.42 + pulse * 4,
          color: 'rgba(52, 211, 153, 0.72)',
          label: 'RECEIVER',
        });
      } else if (target === 'anode' && this.anodes.length > 0) {
        const anode = this.anodes[0];
        targets.push({
          x: anode.position.x,
          y: anode.position.y,
          r: (anode.radius || 18) + 13 + pulse * 4,
          color: 'rgba(245, 158, 11, 0.78)',
          label: 'GLASS ANODE',
        });
      } else if (target === 'overview' || target === 'lab') {
        if (this.emitter) {
          targets.push({
            x: this.emitter.position.x,
            y: this.emitter.position.y,
            r: (this.emitter.radius || 20) + 11 + pulse * 3,
            color: 'rgba(34, 211, 238, 0.6)',
            label: 'EMITTER',
          });
        }
        const movable = this.bumpers.find((b) => b.isMovable());
        if (movable) {
          targets.push({
            x: movable.position.x,
            y: movable.position.y,
            r: ((this.board && this.board.cellSize) || 64) * 0.42 + pulse * 3,
            color: 'rgba(167, 139, 250, 0.62)',
            label: 'BUMPER',
          });
        }
        if (this.receiver) {
          targets.push({
            x: this.receiver.position.x,
            y: this.receiver.position.y,
            r: ((this.board && this.board.cellSize) || 64) * 0.4 + pulse * 3,
            color: 'rgba(52, 211, 153, 0.6)',
            label: 'RECEIVER',
          });
        }
      }

      if (targets.length === 0) return;

      ctx.save();
      for (let i = 0; i < targets.length; i++) {
        const item = targets[i];
        ctx.beginPath();
        ctx.setLineDash([6, 5]);
        ctx.lineDashOffset = -(tut.focusPulse || 0) * 18;
        ctx.arc(item.x, item.y, item.r, 0, Math.PI * 2);
        ctx.strokeStyle = item.color;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.font = '600 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = item.color;
        ctx.fillText(item.label, item.x, item.y - item.r - 6);
      }
      ctx.restore();
    }

    renderEffects(ctx) {
      if (!this.isInitialized) return;

      // Subtle screen illumination during completion sequence
      if (this.screenGlowAlpha > 0.004 && this.config && this.config.CANVAS) {
        const { LOGICAL_WIDTH: w, LOGICAL_HEIGHT: h } = this.config.CANVAS;
        ctx.save();
        if (this.receiver) {
          const rx = this.receiver.position.x;
          const ry = this.receiver.position.y;
          const glow = ctx.createRadialGradient(rx, ry, 10, rx, ry, w * 0.55);
          glow.addColorStop(0, `rgba(34, 211, 238, ${this.screenGlowAlpha.toFixed(3)})`);
          glow.addColorStop(0.45, `rgba(56, 189, 248, ${(this.screenGlowAlpha * 0.35).toFixed(3)})`);
          glow.addColorStop(1, 'rgba(34, 211, 238, 0)');
          ctx.fillStyle = glow;
          ctx.fillRect(0, 0, w, h);
        }
        ctx.restore();
      }

      // Completion particle burst
      for (let i = 0; i < this.successParticles.length; i++) {
        const pt = this.successParticles[i];
        const t = pt.age / pt.duration;
        const alpha = Math.max(0, (1 - t) * 0.9);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.isTungsten ? '#fbbf24' : '#e0faff';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.radius * (1 - t * 0.45), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Subtle emitter directional alignment preview when selected
      if (
        this.gameplayActive &&
        this.emitter &&
        this.emitter.isSelected &&
        !this.isInputLocked() &&
        typeof this.emitter.renderDirectionPreview === 'function'
      ) {
        const previewLen = this.board ? this.board.cellSize * 2.1 : 130;
        this.emitter.renderDirectionPreview(ctx, previewLen);
      }

      // Subtle predicted outgoing reflection preview when a bumper is selected or dragged
      this.renderBumperReflectionPreview(ctx);

      // Interactive tutorial target highlight halo
      this.renderTutorialGuidance(ctx);

      for (let i = 0; i < this.effects.length; i++) {
        const effect = this.effects[i];
        if (effect && typeof effect.render === 'function') {
          effect.render(ctx);
        }
      }

      if (this.effectsManager) {
        this.effectsManager.render(ctx);
      }

      // Render drag snap highlight and translucent placement preview
      if (this.dragState.active && this.dragState.bumper && this.board) {
        const cs = this.board.cellSize;
        const { targetCol, targetRow, isValid, reason, previewX, previewY, bumper } =
          this.dragState;

        if (targetCol >= 0 && targetRow >= 0) {
          const coords = this.board.gridToScreen(targetCol, targetRow);
          ctx.save();
          ctx.fillStyle = isValid
            ? 'rgba(34, 211, 238, 0.14)'
            : 'rgba(239, 68, 68, 0.16)';
          ctx.strokeStyle = isValid
            ? 'rgba(34, 211, 238, 0.85)'
            : 'rgba(245, 158, 11, 0.9)';
          ctx.lineWidth = 1.75;
          if (!isValid) {
            ctx.setLineDash([5, 4]);
          }
          ctx.fillRect(coords.x + 2, coords.y + 2, cs - 4, cs - 4);
          ctx.strokeRect(coords.x + 2, coords.y + 2, cs - 4, cs - 4);
          ctx.restore();
        }

        const drawX = isValid && targetCol >= 0 ? this.dragState.snapX : previewX;
        const drawY = isValid && targetRow >= 0 ? this.dragState.snapY : previewY;
        bumper.renderPreview(ctx, drawX, drawY, isValid);

        if (!isValid) {
          ctx.save();
          ctx.font = '600 9px "JetBrains Mono", Consolas, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillStyle = '#fb923c';
          ctx.fillText(reason.replace(/_/g, ' '), drawX, drawY - cs * 0.42);
          ctx.restore();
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
      const segCount = this.laser ? this.laser.segments.length : 0;
      const dimsLabel = `GRID ${this.board.cols}x${this.board.rows}  //  CLASS: ${(this.levelConfig.difficulty || 'STANDARD').toUpperCase()}  //  SEGMENTS: ${segCount}`;
      ctx.fillText(dimsLabel, 28, barY);

      // Right calibration telemetry: hovered grid cell readout
      ctx.textAlign = 'right';
      if (this.dragState.active && this.dragState.targetCol >= 0) {
        const colStr = String(this.dragState.targetCol).padStart(2, '0');
        const rowStr = String(this.dragState.targetRow).padStart(2, '0');
        ctx.fillStyle = this.dragState.isValid ? p.cyanElectric : p.tungstenWarm;
        ctx.fillText(
          `PLACE [${colStr}, ${rowStr}] // ${this.dragState.isValid ? 'VALID' : this.dragState.reason}`,
          w - 28,
          barY
        );
      } else if (this.hoveredCell.active) {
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
      this.resetThermalState();
      this.resetLevelCompletion();
      this.resetReceiver();
      if (this.board) {
        this.board.resetBoard();
      }
      this.initializeLevel(this.levelConfig);
      this.resetLaser();
    }

    destroyGameplay() {
      this.cancelDrag();
      this.clearSelection();
      this.deselectEmitter();
      if (this.emitter) {
        this.emitter.isHovered = false;
      }
      if (this.hoveredBumper) {
        this.hoveredBumper.isHovered = false;
        this.hoveredBumper = null;
      }
      if (this.laser) {
        this.laser.reset();
        this.laser = null;
      }
      if (this.effectsManager) {
        this.effectsManager.reset();
      }
      this.nozzleParticleCooldown = 0;
      this.suppressInitialReflectionFx = false;
      this.resetThermalState();
      this.resetLevelCompletion();
      this.resetReceiver();
      this.emitter = null;
      this.receiver = null;
      this.bumpers.length = 0;
      this.anodes.length = 0;
      this.entities.length = 0;
      this.colliders.length = 0;
      this.effects.length = 0;
      this.successParticles.length = 0;
      this.lastGeometrySignature = '';
      this._shadowBumpers.length = 0;
      if (this._reflectionPreviewCache) {
        this._reflectionPreviewCache.key = '';
        this._reflectionPreviewCache.value = null;
      }
      this.clearBumperFeedback();
      this.hoveredCell.active = false;
      this.hoveredCell.col = -1;
      this.hoveredCell.row = -1;
      this.hoveredCell.isChasm = false;
      this.sceneTime = 0;
      this.isInitialized = false;
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { GameplayScene, calculateCompletionScore };
  }

  if (global) {
    global.LaserViaduct = global.LaserViaduct || {};
    global.LaserViaduct.GameplayScene = GameplayScene;
    global.LaserViaduct.ScoreSystem = { calculateCompletionScore };
  }
})(typeof window !== 'undefined' ? window : globalThis);
