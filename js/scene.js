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

      this.selectedBumper = null;
      this.hoveredBumper = null;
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

      // Extensible registries for entities, colliders, and effects
      this.entities = [];
      this.colliders = [];
      this.effects = [];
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

      if (!this.board && ns.PuzzleBoard) {
        this.board = new ns.PuzzleBoard(this.config);
      }

      if (this.board) {
        this.board.initializeBoard(this.levelConfig);
        this.syncBoardBounds();
      }

      if (ns.LaserEmitter && this.levelConfig.emitter) {
        const emitterAnimSpeed =
          (this.config.INTERACTION &&
            (this.config.INTERACTION.EMITTER_ROTATION_ANIM_SPEED ||
              this.config.INTERACTION.ROTATION_ANIM_SPEED)) ||
          540;
        this.emitter = new ns.LaserEmitter({
          ...this.levelConfig.emitter,
          rotationAnimSpeed: emitterAnimSpeed,
        });
        this.emitter.isSelected = false;
        this.emitter.isHovered = false;
        this.emitter.syncScreenPosition(this.board);
      }

      if (ns.TargetReceiver && this.levelConfig.receiver) {
        const rxCfg = (this.config && this.config.RECEIVER) || {};
        const receiverOpts = {
          housingRadiusRatio: rxCfg.HOUSING_RADIUS_RATIO,
          apertureRadiusRatio: rxCfg.APERTURE_RADIUS_RATIO,
          angularTolerance: rxCfg.DEFAULT_ANGULAR_TOLERANCE_DEG,
          activationSpeed: rxCfg.ACTIVATION_SPEED,
          deactivationSpeed: rxCfg.DEACTIVATION_SPEED,
          ...this.levelConfig.receiver,
        };
        this.receiver = new ns.TargetReceiver(receiverOpts);
        this.receiver.syncScreenPosition(this.board);
        this.resetReceiver();
      }

      const animSpeed =
        (this.config.INTERACTION && this.config.INTERACTION.ROTATION_ANIM_SPEED) || 540;

      if (ns.Bumper && Array.isArray(this.levelConfig.bumpers)) {
        for (let i = 0; i < this.levelConfig.bumpers.length; i++) {
          const bumperOpts = {
            ...this.levelConfig.bumpers[i],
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
      this.resetLevelCompletion();
      this.resetThermalState();
      this.isInitialized = true;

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

    selectEmitter() {
      if (this.isInputLocked() || !this.emitter) return false;
      this.cancelDrag();
      this.clearSelection();
      this.emitter.isSelected = true;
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
        this.spawnPlacementEffect(
          this.emitter.position.x,
          this.emitter.position.y
        );
        this.retraceLaser();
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
        this.spawnPlacementEffect(
          this.emitter.position.x,
          this.emitter.position.y
        );
        this.retraceLaser();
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
      const valid = this.isReceiverConnectionValid();
      if (valid) {
        const intersection = this.checkReceiverIntersection();
        this.activateReceiver(intersection);
        return true;
      }
      this.deactivateReceiver();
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

      for (let i = 0; i < this.anodes.length; i++) {
        const anode = this.anodes[i];
        if (!anode) continue;
        if (disabled || typeof checkHit !== 'function') {
          anode.setHeatExposure(0);
          continue;
        }
        const hit = checkHit(this.laser.segments, anode);
        anode.setHeatExposure(hit ? hit.exposure : 0);
      }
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

      this.thermalState.temperature = peakTemp;
      this.thermalState.maxTemperature = peakMax;
      this.thermalState.progress = peakProgress;
      this.thermalState.status = worstStatus;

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
       Bumper Selection, Dragging & Rotation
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

    selectBumper(bumper) {
      if (this.selectedBumper && this.selectedBumper !== bumper) {
        this.selectedBumper.isSelected = false;
      }
      if (bumper && bumper.isMovable()) {
        bumper.isSelected = true;
        this.selectedBumper = bumper;
      } else {
        this.selectedBumper = null;
      }
    }

    clearSelection() {
      if (this.selectedBumper) {
        this.selectedBumper.isSelected = false;
        this.selectedBumper = null;
      }
    }

    beginDrag(bumper, pointerX, pointerY) {
      if (this.isInputLocked() || !bumper || !bumper.isMovable()) return false;

      this.selectBumper(bumper);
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
    }

    updateDrag(pointerX, pointerY) {
      if (!this.dragState.active || !this.dragState.bumper || !this.board) return;

      const ns = global.LaserViaduct || {};
      const validate = ns.EntityHelpers && ns.EntityHelpers.validateBumperPlacement;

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

      if (typeof validate === 'function') {
        const result = validate(
          hit.col,
          hit.row,
          this.dragState.bumper,
          this.board,
          this.emitter,
          this.receiver,
          this.bumpers,
          this.anodes
        );
        this.dragState.isValid = result.valid;
        this.dragState.reason = result.reason;
      }
    }

    commitDrag() {
      if (!this.dragState.active || !this.dragState.bumper) return;

      const bumper = this.dragState.bumper;
      const moved =
        this.dragState.targetCol !== this.dragState.originCol ||
        this.dragState.targetRow !== this.dragState.originRow;

      if (this.dragState.isValid && moved) {
        bumper.position.col = this.dragState.targetCol;
        bumper.position.row = this.dragState.targetRow;
        bumper.syncScreenPosition(this.board);
        this.scoreState.successfulMoves += 1;
        this.scoreState.currentScore = this.calculateScore(false);
        this.spawnPlacementEffect(bumper.position.x, bumper.position.y);
        this.retraceLaser();
      }

      bumper.isDragSource = false;
      this.dragState.active = false;
      this.dragState.bumper = null;
    }

    cancelDrag() {
      if (!this.dragState.active) return;
      if (this.dragState.bumper) {
        this.dragState.bumper.isDragSource = false;
      }
      this.dragState.active = false;
      this.dragState.bumper = null;
    }

    rotateSelectedBumper(deltaDeg) {
      if (
        this.isInputLocked() ||
        !this.selectedBumper ||
        !this.selectedBumper.isMovable() ||
        this.dragState.active
      ) {
        return false;
      }
      if (this.selectedBumper.rotateBy(deltaDeg)) {
        this.scoreState.successfulRotations += 1;
        this.scoreState.currentScore = this.calculateScore(false);
        this.spawnPlacementEffect(
          this.selectedBumper.position.x,
          this.selectedBumper.position.y
        );
        this.retraceLaser();
        return true;
      }
      return false;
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
          if (hitBumper && hitBumper.isMovable()) {
            this.beginDrag(hitBumper, pointer.pressX, pointer.pressY);
            inputManager.setCursor('grabbing');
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
          (this.config.INTERACTION && this.config.INTERACTION.ROTATION_STEP_DEG) || 45;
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
      this.resetLaser();
    }

    updateGameplay(deltaTime, inputManager) {
      if (!this.isInitialized) return;

      this.sceneTime += deltaTime;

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
        this.emitter &&
        this.emitter.isSelected &&
        !this.isInputLocked() &&
        typeof this.emitter.renderDirectionPreview === 'function'
      ) {
        const previewLen = this.board ? this.board.cellSize * 2.1 : 130;
        this.emitter.renderDirectionPreview(ctx, previewLen);
      }

      for (let i = 0; i < this.effects.length; i++) {
        const effect = this.effects[i];
        if (effect && typeof effect.render === 'function') {
          effect.render(ctx);
        }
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
