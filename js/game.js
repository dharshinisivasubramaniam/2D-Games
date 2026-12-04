/**
 * Laser Viaduct — Core Game Engine, Loop, and Screen Management
 * Phase 2: Structured requestAnimationFrame loop, 5-layer rendering pipeline,
 * screen state machine, and integration with InputManager & GameplayScene.
 */
(function (global) {
  'use strict';

  class GameEngine {
    constructor(
      canvas,
      config,
      inputManager,
      gameplayScene,
      progressManager,
      settingsManager,
      audioManager,
      tutorialManager,
      achievementManager
    ) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.config = config;
      this.input = inputManager || null;
      this.scene = gameplayScene || null;

      const ns = global.LaserViaduct || {};
      this.progressManager =
        progressManager ||
        (ns.ProgressManager ? new ns.ProgressManager(config) : null);
      this.settingsManager =
        settingsManager ||
        (ns.SettingsManager ? new ns.SettingsManager(config) : null);
      this.audio =
        audioManager ||
        (ns.AudioManager ? new ns.AudioManager(config) : null);
      this.tutorialManager =
        tutorialManager ||
        (ns.TutorialManager ? new ns.TutorialManager(config, this.settingsManager) : null);
      this.achievementManager =
        achievementManager ||
        (ns.AchievementManager
          ? new ns.AchievementManager(
              config,
              this.progressManager,
              null,
              this.settingsManager
            )
          : null);

      this.state = config.createInitialState();
      this.hydrateProgressState(true);
      this.hydrateSettingsState();
      this.hydrateTutorialState(true);
      this.hydrateAchievementState();
      this.validScreens = new Set(Object.values(config.SCREENS));

      if (this.tutorialManager && typeof this.tutorialManager.setHandlers === 'function') {
        this.tutorialManager.setHandlers({
          onComplete: () => {
            if (this.achievementManager) {
              this.achievementManager.recordTutorialCompleted();
              this.hydrateAchievementState();
            }
          },
        });
      }

      if (this.scene && typeof this.scene.setAudioManager === 'function') {
        this.scene.setAudioManager(this.audio);
      }
      if (this.scene && typeof this.scene.setTutorialActionHandler === 'function') {
        this.scene.setTutorialActionHandler((actionName, meta) => {
          this.handleTutorialPlayerAction(actionName, meta);
        });
      }
      if (this.audio && typeof this.audio.applySettings === 'function') {
        this.audio.applySettings(this.state.settings);
      }

      this.particles = this.createAmbientParticles();
      this.tubeNodes = this.createTubeNodeDefinitions();
      this.caches = {
        background: null,
        grid: null,
        environment: null,
        cyanGlow: null,
        tungstenGlow: null,
      };

      this.animationFrameId = null;
      this.isLoopRunning = false;
      this.isInitialized = false;
      this.lastTimestamp = 0;
      this.elapsedTime = 0;
      this.onStateChange = null;
      this._lastCanvasDpr = 0;
      this._resizeRafId = null;

      this.boundHandleFrame = this.handleFrame.bind(this);
      this.boundHandleResize = this.scheduleResize.bind(this);
      this.boundHandleVisibility = this.handleVisibilityChange.bind(this);

      if (this.scene && typeof this.scene.setCompletionCallback === 'function') {
        this.scene.setCompletionCallback(() => {
          this.completeLevel();
        });
      }
      if (this.scene && typeof this.scene.setThermalFailureCallback === 'function') {
        this.scene.setThermalFailureCallback((summary) => {
          this.triggerThermalFailure(summary);
        });
      }
    }

    init(onStateChange) {
      this.onStateChange = onStateChange;
      if (this.isInitialized) {
        window.removeEventListener('resize', this.boundHandleResize);
        document.removeEventListener('visibilitychange', this.boundHandleVisibility);
      }
      this.initRenderCaches();
      this.resizeCanvas(true);

      window.addEventListener('resize', this.boundHandleResize);
      document.addEventListener('visibilitychange', this.boundHandleVisibility);
      this.isInitialized = true;

      if (this.input) {
        this.input.attach();
        this.input.setEscapeHandler(() => this.handleEscapeKey());
      }
      if (this.audio && typeof this.audio.attachUnlockListeners === 'function') {
        this.audio.attachUnlockListeners(window);
      }

      this.notifyStateChange();
      this.startLoop();
    }

    destroy() {
      this.stopLoop();
      if (this._resizeRafId !== null) {
        cancelAnimationFrame(this._resizeRafId);
        this._resizeRafId = null;
      }
      window.removeEventListener('resize', this.boundHandleResize);
      document.removeEventListener('visibilitychange', this.boundHandleVisibility);
      this.isInitialized = false;

      if (this.input) {
        this.input.destroy();
      }
      if (this.audio && typeof this.audio.destroy === 'function') {
        this.audio.destroy();
      }
      if (this.scene) {
        this.scene.destroyGameplay();
      }
    }

    hydrateSettingsState() {
      if (!this.settingsManager) return;
      const saved = this.settingsManager.getSettings();
      this.state.settings = {
        ...this.state.settings,
        ...saved,
      };
      if (this.tutorialManager && typeof this.tutorialManager.syncFromSettings === 'function') {
        this.tutorialManager.syncFromSettings();
      }
    }

    hydrateTutorialState(checkWelcome) {
      if (!this.tutorialManager) return;
      const t = this.tutorialManager.getState();
      this.state.tutorialActive = t.active;
      this.state.tutorialCompleted = t.completed;
      this.state.tutorialSkipped = t.skipped;
      this.state.tutorialPaused = t.paused;
      this.state.tutorialStepIndex = t.stepIndex;
      this.state.tutorialTotalSteps = t.totalSteps;
      this.state.tutorialStepTitle = t.title;
      this.state.tutorialStepInstruction = t.instruction;
      this.state.tutorialActionLabel = t.actionLabel;
      this.state.tutorialFocusTarget = t.focusTarget;
      this.state.tutorialStepCompleted = t.stepCompleted;
      this.state.tutorialKeys = [...t.keys];
      this.state.settings.tutorialCompleted = t.completed;
      this.state.settings.tutorialSkipped = t.skipped;

      if (checkWelcome && this.state.currentScreen === this.config.SCREENS.MAIN_MENU) {
        const progress = this.progressManager ? this.progressManager.getProgress() : null;
        this.state.isWelcomeOpen = this.tutorialManager.shouldShowWelcome(progress);
      }
      if (this.scene && typeof this.scene.setTutorialGuidance === 'function') {
        this.scene.setTutorialGuidance(t);
      }
    }

    syncTutorialState(suppressNotify) {
      if (!this.tutorialManager) return false;
      const t = this.tutorialManager.getState();
      const changed =
        this.state.tutorialActive !== t.active ||
        this.state.tutorialCompleted !== t.completed ||
        this.state.tutorialSkipped !== t.skipped ||
        this.state.tutorialPaused !== t.paused ||
        this.state.tutorialStepIndex !== t.stepIndex ||
        this.state.tutorialStepCompleted !== t.stepCompleted;

      this.hydrateTutorialState(false);
      if (changed && !suppressNotify) {
        this.notifyStateChange();
      }
      return changed;
    }

    getChamberIntroData(levelId) {
      const targetId = levelId || this.state.chamberIntroLevelId || this.state.currentLevel || 1;
      if (this.tutorialManager && typeof this.tutorialManager.getChamberIntro === 'function') {
        return this.tutorialManager.getChamberIntro(targetId);
      }
      return null;
    }

    openChamberIntro(levelId) {
      const targetLevel = levelId || this.state.currentLevel || 1;
      if (!this.isLevelUnlocked(targetLevel)) {
        return false;
      }
      this.state.currentLevel = targetLevel;
      this.state.chamberIntroLevelId = targetLevel;
      this.state.isWelcomeOpen = false;
      this.state.isAchievementsOpen = false;
      this.state.isResetConfirmOpen = false;
      if (
        this.state.settings &&
        this.state.settings.showChamberIntros === false
      ) {
        return this.startGame(targetLevel);
      }
      this.state.isChamberIntroOpen = true;
      this.notifyStateChange();
      return true;
    }

    closeChamberIntro() {
      if (!this.state.isChamberIntroOpen) return false;
      this.state.isChamberIntroOpen = false;
      this.notifyStateChange();
      return true;
    }

    startChamberFromIntro(disableFutureIntros) {
      if (disableFutureIntros) {
        this.updateSetting('showChamberIntros', false);
      }
      const targetId = this.state.chamberIntroLevelId || this.state.currentLevel || 1;
      this.state.isChamberIntroOpen = false;
      return this.startGame(targetId);
    }

    startTutorial() {
      if (!this.tutorialManager) return false;
      this.state.isWelcomeOpen = false;
      this.state.isChamberIntroOpen = false;
      this.state.isSettingsOpen = false;
      this.state.isAchievementsOpen = false;
      this.state.isResetConfirmOpen = false;
      this.state.activeHintText = '';
      this.state.currentLevel = 1;
      this.tutorialManager.startTutorial();
      this.hydrateTutorialState(false);

      if (this.scene) {
        this.scene.initializeLevel(this.config.LEVELS[0]);
        if (typeof this.scene.setTutorialGuidance === 'function') {
          this.scene.setTutorialGuidance(this.tutorialManager.getState());
        }
      }
      if (this.state.currentScreen === this.config.SCREENS.GAMEPLAY) {
        this.syncGameplayTelemetry(true);
        this.notifyStateChange();
      } else {
        this.transitionTo(this.config.SCREENS.GAMEPLAY);
      }
      return true;
    }

    restartTutorial() {
      return this.startTutorial();
    }

    continueTutorialStep() {
      if (!this.tutorialManager) return false;
      const step = this.tutorialManager.getCurrentStep();
      if (step && step.type === 'complete') {
        return this.finishTutorialToChamber(1);
      }
      const moved = this.tutorialManager.continueStep();
      if (moved) {
        this.syncTutorialState(false);
      }
      return moved;
    }

    skipTutorialStep() {
      if (!this.tutorialManager) return false;
      const moved = this.tutorialManager.skipStep();
      if (moved) {
        if (this.achievementManager) {
          this.achievementManager.recordHintUsed(1);
          this.hydrateAchievementState();
        }
        this.syncTutorialState(false);
      }
      return moved;
    }

    skipTutorial() {
      if (!this.tutorialManager) return false;
      this.tutorialManager.skipTutorial();
      this.state.isWelcomeOpen = false;
      this.hydrateTutorialState(false);
      if (this.state.currentScreen === this.config.SCREENS.GAMEPLAY) {
        this.returnToMenu();
      } else {
        this.notifyStateChange();
      }
      return true;
    }

    exitTutorial() {
      if (!this.tutorialManager) return false;
      this.tutorialManager.exitTutorial();
      this.hydrateTutorialState(false);
      if (this.state.currentScreen === this.config.SCREENS.GAMEPLAY) {
        this.returnToMenu();
      } else {
        this.notifyStateChange();
      }
      return true;
    }

    finishTutorialToChamber(levelId) {
      if (this.tutorialManager) {
        this.tutorialManager.completeTutorial();
        this.hydrateTutorialState(false);
      }
      const targetId = levelId || 1;
      if (this.state.settings && this.state.settings.showChamberIntros) {
        this.transitionTo(this.config.SCREENS.MAIN_MENU);
        this.openChamberIntro(targetId);
        return true;
      }
      return this.startGame(targetId);
    }

    handleTutorialPlayerAction(actionName, meta) {
      if (!this.tutorialManager || !this.tutorialManager.isActive()) return false;
      const advanced = this.tutorialManager.recordPlayerAction(actionName, meta);
      if (advanced) {
        if (this.audio && typeof this.audio.playSound === 'function') {
          this.audio.playSound('menu_nav');
        }
        this.syncTutorialState(false);
      }
      return advanced;
    }

    playUiSound(type) {
      if (this.audio && typeof this.audio.unlock === 'function') {
        this.audio.unlock();
      }
      if (this.audio && typeof this.audio.playSound === 'function') {
        return this.audio.playSound(type || 'ui_click');
      }
      return false;
    }

    hydrateAchievementState() {
      if (!this.achievementManager) return;
      const st = this.achievementManager.getState();
      this.state.playerStats = st.stats;
      this.state.achievements = st.achievements;
    }

    setAchievementsOpen(isOpen) {
      const next = Boolean(isOpen);
      if (this.state.isAchievementsOpen === next) {
        return;
      }
      this.state.isAchievementsOpen = next;
      if (next) {
        this.state.isSettingsOpen = false;
        this.state.isResetConfirmOpen = false;
        if (this.achievementManager) {
          this.achievementManager.syncFromProgress(
            this.progressManager ? this.progressManager.getProgress() : null,
            this.state.settings,
            false
          );
          this.hydrateAchievementState();
        }
      }
      this.notifyStateChange();
    }

    requestGameplayHint() {
      if (this.state.currentScreen !== this.config.SCREENS.GAMEPLAY) {
        return false;
      }
      const level = this.getActiveLevelConfig();
      if (!level) return false;
      if (this.achievementManager) {
        this.achievementManager.recordHintUsed(level.id);
        this.hydrateAchievementState();
      }
      const rx = level.receiver || {};
      const hintParts = [];
      if (level.objective) {
        hintParts.push(level.objective);
      }
      if (rx.acceptedDirection) {
        hintParts.push(`Aperture accepts beam moving ${rx.acceptedDirection}.`);
      }
      this.state.activeHintText = `${level.code} BRIEFING // ${hintParts.join(' ')}`;
      this.notifyStateChange();
      return true;
    }

    dismissGameplayHint() {
      if (!this.state.activeHintText) return false;
      this.state.activeHintText = '';
      this.notifyStateChange();
      return true;
    }

    getState() {
      return {
        ...this.state,
        unlockedLevels: [...this.state.unlockedLevels],
        completedLevels: [...this.state.completedLevels],
        bestScores: { ...this.state.bestScores },
        newlyUnlockedAchievements: [...(this.state.newlyUnlockedAchievements || [])],
        playerStats: {
          ...(this.state.playerStats || {}),
          bestScores: {
            ...((this.state.playerStats && this.state.playerStats.bestScores) || {}),
          },
        },
        achievements: Array.isArray(this.state.achievements)
          ? this.state.achievements.map((a) => ({ ...a }))
          : [],
        settings: { ...this.state.settings },
      };
    }

    hydrateProgressState(setCurrentToLastPlayed) {
      if (!this.progressManager) return;
      const p = this.progressManager.getProgress();
      this.state.unlockedLevels = [...p.unlockedLevels];
      this.state.completedLevels = [...p.completedLevels];
      this.state.bestScores = { ...p.bestScores };
      this.state.totalCompleted = p.totalCompleted;
      this.state.gameCompleted = p.gameCompleted;
      this.state.lastPlayedLevel = p.lastPlayedLevel;
      if (setCurrentToLastPlayed) {
        this.state.currentLevel = p.lastPlayedLevel || 1;
      }
    }

    isLevelUnlocked(levelId) {
      if (this.progressManager) {
        return this.progressManager.isLevelUnlocked(levelId);
      }
      return this.state.unlockedLevels.includes(levelId);
    }

    notifyStateChange() {
      if (typeof this.onStateChange === 'function') {
        this.onStateChange(this.getState());
      }
    }

    /* =========================================================
       Screen Management
       ========================================================= */
    transitionTo(nextScreen) {
      if (!this.validScreens.has(nextScreen)) {
        return false;
      }

      const SCREENS = this.config.SCREENS;
      const previousScreen = this.state.currentScreen;
      if (previousScreen === nextScreen) {
        return true;
      }

      this.state.currentScreen = nextScreen;

      if (this.input) {
        this.input.resetTransientState();
      }

      switch (nextScreen) {
        case SCREENS.MAIN_MENU:
        case SCREENS.LEVEL_SELECT: {
          const initialScore =
            (this.config.SCORING && typeof this.config.SCORING.INITIAL_SCORE === 'number')
              ? this.config.SCORING.INITIAL_SCORE
              : 0;
          const ambientTemp =
            (this.config.THERMAL && typeof this.config.THERMAL.AMBIENT_TEMPERATURE === 'number')
              ? this.config.THERMAL.AMBIENT_TEMPERATURE
              : 22;
          const maxTemp =
            (this.config.THERMAL && typeof this.config.THERMAL.MAX_TEMPERATURE === 'number')
              ? this.config.THERMAL.MAX_TEMPERATURE
              : 100;
          this.state.gameStarted = false;
          this.state.isPaused = false;
          this.state.isSettingsOpen = false;
          this.state.isAchievementsOpen = false;
          this.state.isResetConfirmOpen = false;
          this.state.targetConnected = false;
          this.state.levelCompleted = false;
          this.state.completionTriggered = false;
          this.state.completionTime = 0;
          this.state.finalScore = 0;
          this.state.successfulMoves = 0;
          this.state.successfulRotations = 0;
          this.state.newlyUnlockedLevel = null;
          this.state.isNewBestScore = false;
          this.state.newlyUnlockedAchievements = [];
          this.state.activeHintText = '';
          this.state.anodeTemperature = ambientTemp;
          this.state.maxAnodeTemperature = maxTemp;
          this.state.thermalStatus = 'NORMAL';
          this.state.thermalProgress = 0;
          this.state.isThermalFailed = false;
          this.state.thermalFailureReason = '';
          this.state.emitterSelected = false;
          this.state.emitterDirection = 'RIGHT';
          this.state.emitterAngleDeg = 0;
          this.state.bumperSelected = false;
          this.state.bumperId = '';
          this.state.bumperAngleDeg = 0;
          this.state.bumperLocked = false;
          this.state.bumperPlacementStatus = 'READY';
          this.state.bumperFeedbackMessage = '';
          this.state.bumperHasReflection = false;
          this.state.bumperReflectionAngleDeg = null;
          this.state.score = initialScore;
          if (this.scene) {
            if (typeof this.scene.setGameplayActive === 'function') {
              this.scene.setGameplayActive(false);
            }
            this.scene.destroyGameplay();
          }
          if (this.tutorialManager && this.tutorialManager.isActive()) {
            this.tutorialManager.exitTutorial();
            this.hydrateTutorialState(false);
          }
          if (this.audio && typeof this.audio.stopSceneAudio === 'function') {
            this.audio.stopSceneAudio();
          }
          break;
        }

        case SCREENS.GAMEPLAY: {
          this.state.gameStarted = true;
          this.state.isPaused = false;
          this.state.isWelcomeOpen = false;
          this.state.isChamberIntroOpen = false;
          const levelConfig = this.getActiveLevelConfig();
          if (this.scene && (!this.scene.isInitialized || previousScreen !== SCREENS.PAUSED)) {
            this.scene.initializeLevel(levelConfig);
          }
          if (this.scene && typeof this.scene.setGameplayActive === 'function') {
            this.scene.setGameplayActive(!this.state.isSettingsOpen);
          }
          if (this.tutorialManager && this.tutorialManager.isActive()) {
            this.tutorialManager.setPaused(Boolean(this.state.isSettingsOpen));
            this.hydrateTutorialState(false);
          }
          if (this.audio) {
            this.audio.setPaused(Boolean(this.state.isSettingsOpen));
            if (typeof this.audio.startAmbient === 'function') {
              this.audio.startAmbient();
            }
            if (previousScreen === SCREENS.PAUSED) {
              this.audio.playSound('resume');
            } else {
              this.audio.playSound('laser_activate');
            }
          }
          this.syncGameplayTelemetry(true);
          break;
        }

        case SCREENS.LEVEL_COMPLETE:
          this.state.isPaused = true;
          this.state.isSettingsOpen = false;
          if (this.tutorialManager && this.tutorialManager.isActive()) {
            this.tutorialManager.setPaused(true);
            this.hydrateTutorialState(false);
          }
          if (this.scene && typeof this.scene.setGameplayActive === 'function') {
            this.scene.setGameplayActive(false);
          }
          if (this.audio) {
            this.audio.setPaused(true);
          }
          this.syncGameplayTelemetry(true);
          if (this.scene) {
            this.scene.cancelDrag();
          }
          if (this.input) {
            this.input.setCursor('default');
          }
          break;

        case SCREENS.PAUSED:
          this.state.isPaused = true;
          if (this.tutorialManager && this.tutorialManager.isActive()) {
            this.tutorialManager.setPaused(true);
            this.hydrateTutorialState(false);
          }
          if (this.scene) {
            if (typeof this.scene.setGameplayActive === 'function') {
              this.scene.setGameplayActive(false);
            }
            this.scene.cancelDrag();
          }
          if (this.audio) {
            this.audio.setPaused(true);
            this.audio.playSound('pause');
          }
          if (this.input) {
            this.input.setCursor('default');
          }
          break;

        case SCREENS.GAME_OVER:
          this.state.isPaused = true;
          this.state.isSettingsOpen = false;
          if (this.tutorialManager && this.tutorialManager.isActive()) {
            this.tutorialManager.setPaused(true);
            this.hydrateTutorialState(false);
          }
          if (this.scene && typeof this.scene.setGameplayActive === 'function') {
            this.scene.setGameplayActive(false);
          }
          if (this.audio) {
            this.audio.setPaused(true);
          }
          this.syncGameplayTelemetry(true);
          if (this.scene) {
            this.scene.cancelDrag();
          }
          if (this.input) {
            this.input.setCursor('default');
          }
          break;
      }

      this.notifyStateChange();
      return true;
    }

    getActiveLevelConfig() {
      return (
        this.config.LEVELS.find((lvl) => lvl.id === this.state.currentLevel) ||
        this.config.LEVELS[0]
      );
    }

    selectLevel(levelId) {
      if (!this.isLevelUnlocked(levelId)) {
        return false;
      }
      this.state.currentLevel = levelId;
      this.state.lastPlayedLevel = levelId;
      if (this.progressManager) {
        this.progressManager.setLastPlayedLevel(levelId);
      }
      this.notifyStateChange();
      return true;
    }

    openLevelSelect() {
      this.transitionTo(this.config.SCREENS.LEVEL_SELECT);
    }

    startGame(levelId) {
      const targetLevel = levelId || this.state.currentLevel;
      if (!this.isLevelUnlocked(targetLevel)) {
        return false;
      }
      this.state.currentLevel = targetLevel;
      this.state.lastPlayedLevel = targetLevel;
      this.state.newlyUnlockedLevel = null;
      this.state.isNewBestScore = false;
      this.state.newlyUnlockedAchievements = [];
      this.state.activeHintText = '';
      this.state.isSettingsOpen = false;
      this.state.isResetConfirmOpen = false;
      this.state.isWelcomeOpen = false;
      this.state.isChamberIntroOpen = false;
      this.state.isAchievementsOpen = false;
      if (this.progressManager) {
        this.progressManager.setLastPlayedLevel(targetLevel);
      }
      if (this.achievementManager) {
        this.achievementManager.recordAttemptStart(targetLevel);
        this.hydrateAchievementState();
      }
      if (this.scene) {
        this.scene.initializeLevel(this.getActiveLevelConfig());
      }
      if (this.state.currentScreen === this.config.SCREENS.GAMEPLAY) {
        this.syncGameplayTelemetry(true);
        if (this.audio) {
          this.audio.setPaused(false);
          if (typeof this.audio.startAmbient === 'function') {
            this.audio.startAmbient();
          }
          this.audio.playSound('laser_activate');
        }
        this.notifyStateChange();
      } else {
        this.syncGameplayTelemetry(true);
        this.transitionTo(this.config.SCREENS.GAMEPLAY);
      }
      return true;
    }

    goToNextLevel() {
      const nextLevelId = this.state.currentLevel + 1;
      const exists = this.config.LEVELS.some((lvl) => lvl.id === nextLevelId);
      if (!exists || !this.isLevelUnlocked(nextLevelId)) {
        return false;
      }
      return this.startGame(nextLevelId);
    }

    retryLevel() {
      this.state.isPaused = false;
      this.state.isSettingsOpen = false;
      this.state.isResetConfirmOpen = false;
      this.state.newlyUnlockedLevel = null;
      this.state.isNewBestScore = false;
      this.state.newlyUnlockedAchievements = [];
      this.state.activeHintText = '';
      if (this.achievementManager && !this.state.tutorialActive) {
        this.achievementManager.recordAttemptStart(this.state.currentLevel);
        this.hydrateAchievementState();
      }
      if (this.scene) {
        this.scene.resetGameplay();
      }
      if (this.state.currentScreen === this.config.SCREENS.GAMEPLAY) {
        this.syncGameplayTelemetry(true);
        if (this.audio) {
          this.audio.setPaused(false);
          if (typeof this.audio.startAmbient === 'function') {
            this.audio.startAmbient();
          }
          this.audio.playSound('laser_activate');
        }
        this.notifyStateChange();
      } else {
        this.syncGameplayTelemetry(true);
        this.transitionTo(this.config.SCREENS.GAMEPLAY);
      }
    }

    syncGameplayTelemetry(suppressNotify) {
      const connected = Boolean(
        this.scene &&
        typeof this.scene.isReceiverConnected === 'function' &&
        this.scene.isReceiverConnected()
      );
      const summary =
        this.scene && typeof this.scene.getCompletionSummary === 'function'
          ? this.scene.getCompletionSummary()
          : {
              levelCompleted: false,
              completionTriggered: false,
              completionTime: 0,
              finalScore: 0,
              successfulMoves: 0,
              successfulRotations: 0,
              score: 0,
            };

      const thermal =
        this.scene && typeof this.scene.getThermalSummary === 'function'
          ? this.scene.getThermalSummary()
          : {
              temperature: 22,
              maxTemperature: 100,
              status: 'NORMAL',
              progress: 0,
              overheated: false,
              failureReason: '',
            };

      const emitterSummary =
        this.scene && typeof this.scene.getEmitterSummary === 'function'
          ? this.scene.getEmitterSummary()
          : {
              selected: false,
              direction: 'RIGHT',
              angleDeg: 0,
              active: false,
            };

      const bumperSummary =
        this.scene && typeof this.scene.getBumperSummary === 'function'
          ? this.scene.getBumperSummary()
          : {
              selected: false,
              id: '',
              angleDeg: 0,
              locked: false,
              placementStatus: 'READY',
              feedbackMessage: '',
              hasReflection: false,
              reflectionAngleDeg: null,
            };

      const changed =
        this.state.targetConnected !== connected ||
        this.state.levelCompleted !== summary.levelCompleted ||
        this.state.completionTriggered !== summary.completionTriggered ||
        this.state.completionTime !== summary.completionTime ||
        this.state.finalScore !== summary.finalScore ||
        this.state.successfulMoves !== summary.successfulMoves ||
        this.state.successfulRotations !== summary.successfulRotations ||
        this.state.score !== summary.score ||
        Math.abs(this.state.anodeTemperature - thermal.temperature) > 0.05 ||
        this.state.maxAnodeTemperature !== thermal.maxTemperature ||
        this.state.thermalStatus !== thermal.status ||
        this.state.isThermalFailed !== thermal.overheated ||
        this.state.thermalFailureReason !== thermal.failureReason ||
        this.state.emitterSelected !== emitterSummary.selected ||
        this.state.emitterDirection !== emitterSummary.direction ||
        this.state.emitterAngleDeg !== emitterSummary.angleDeg ||
        this.state.bumperSelected !== bumperSummary.selected ||
        this.state.bumperId !== bumperSummary.id ||
        this.state.bumperAngleDeg !== bumperSummary.angleDeg ||
        this.state.bumperLocked !== bumperSummary.locked ||
        this.state.bumperPlacementStatus !== bumperSummary.placementStatus ||
        this.state.bumperFeedbackMessage !== bumperSummary.feedbackMessage ||
        this.state.bumperHasReflection !== bumperSummary.hasReflection ||
        this.state.bumperReflectionAngleDeg !== bumperSummary.reflectionAngleDeg;

      if (changed) {
        this.state.targetConnected = connected;
        this.state.levelCompleted = summary.levelCompleted;
        this.state.completionTriggered = summary.completionTriggered;
        this.state.completionTime = summary.completionTime;
        this.state.finalScore = summary.finalScore;
        this.state.successfulMoves = summary.successfulMoves;
        this.state.successfulRotations = summary.successfulRotations;
        this.state.score = summary.score;
        this.state.anodeTemperature = thermal.temperature;
        this.state.maxAnodeTemperature = thermal.maxTemperature;
        this.state.thermalStatus = thermal.status;
        this.state.thermalProgress = thermal.progress;
        this.state.isThermalFailed = thermal.overheated;
        this.state.thermalFailureReason = thermal.failureReason;
        this.state.emitterSelected = emitterSummary.selected;
        this.state.emitterDirection = emitterSummary.direction;
        this.state.emitterAngleDeg = emitterSummary.angleDeg;
        this.state.bumperSelected = bumperSummary.selected;
        this.state.bumperId = bumperSummary.id;
        this.state.bumperAngleDeg = bumperSummary.angleDeg;
        this.state.bumperLocked = bumperSummary.locked;
        this.state.bumperPlacementStatus = bumperSummary.placementStatus;
        this.state.bumperFeedbackMessage = bumperSummary.feedbackMessage;
        this.state.bumperHasReflection = bumperSummary.hasReflection;
        this.state.bumperReflectionAngleDeg = bumperSummary.reflectionAngleDeg;

        if (!suppressNotify) {
          this.notifyStateChange();
        }
      }
      return changed;
    }

    syncReceiverHudState(suppressNotify) {
      return this.syncGameplayTelemetry(suppressNotify);
    }

    togglePause() {
      const SCREENS = this.config.SCREENS;
      if (
        this.state.levelCompleted ||
        this.state.completionTriggered ||
        this.state.isThermalFailed ||
        this.state.currentScreen === SCREENS.LEVEL_COMPLETE ||
        this.state.currentScreen === SCREENS.GAME_OVER
      ) {
        return;
      }
      if (this.state.currentScreen === SCREENS.GAMEPLAY) {
        this.transitionTo(SCREENS.PAUSED);
      } else if (this.state.currentScreen === SCREENS.PAUSED) {
        this.transitionTo(SCREENS.GAMEPLAY);
      }
    }

    returnToMenu() {
      this.transitionTo(this.config.SCREENS.MAIN_MENU);
    }

    completeLevel() {
      if (this.state.currentScreen === this.config.SCREENS.GAMEPLAY) {
        this.syncGameplayTelemetry(true);
        if (this.progressManager) {
          const res = this.progressManager.completeLevel(
            this.state.currentLevel,
            this.state.finalScore
          );
          this.hydrateProgressState(false);
          this.state.newlyUnlockedLevel = res.unlockedNextLevelId;
          this.state.isNewBestScore = res.isNewBest;
        }
        if (this.achievementManager) {
          const levelCfg = this.getActiveLevelConfig();
          const achRes = this.achievementManager.recordCompletion({
            levelId: this.state.currentLevel,
            score: this.state.finalScore,
            moves: this.state.successfulMoves,
            rotations: this.state.successfulRotations,
            parMoves: levelCfg ? levelCfg.parMoves : null,
            tutorialCompleted: this.state.tutorialCompleted,
            progress: this.progressManager ? this.progressManager.getProgress() : null,
          });
          this.state.newlyUnlockedAchievements = achRes.newlyUnlocked || [];
          this.hydrateAchievementState();
        }
        this.transitionTo(this.config.SCREENS.LEVEL_COMPLETE);
      }
    }

    setResetConfirmOpen(isOpen) {
      const next = Boolean(isOpen);
      if (this.state.isResetConfirmOpen === next) {
        return;
      }
      this.state.isResetConfirmOpen = next;
      this.notifyStateChange();
    }

    resetSavedProgress() {
      if (this.progressManager) {
        this.progressManager.resetProgress();
        this.hydrateProgressState(true);
      } else {
        this.state.currentLevel = 1;
        this.state.unlockedLevels = [1];
        this.state.completedLevels = [];
        this.state.bestScores = {};
        this.state.totalCompleted = 0;
        this.state.gameCompleted = false;
        this.state.lastPlayedLevel = 1;
      }
      this.state.newlyUnlockedLevel = null;
      this.state.isNewBestScore = false;
      this.state.newlyUnlockedAchievements = [];
      this.state.activeHintText = '';
      this.state.isResetConfirmOpen = false;
      this.state.isSettingsOpen = false;
      if (this.achievementManager) {
        this.achievementManager.reset();
        this.hydrateAchievementState();
      }

      if (this.state.currentScreen !== this.config.SCREENS.MAIN_MENU) {
        this.transitionTo(this.config.SCREENS.MAIN_MENU);
      } else {
        this.notifyStateChange();
      }
    }

    triggerThermalFailure(summary) {
      if (
        this.state.currentScreen === this.config.SCREENS.GAMEPLAY &&
        !this.state.levelCompleted
      ) {
        this.syncGameplayTelemetry(true);
        this.state.isThermalFailed = true;
        this.state.thermalStatus = 'OVERHEATED';
        if (summary && summary.failureReason) {
          this.state.thermalFailureReason = summary.failureReason;
        }
        if (this.achievementManager) {
          this.achievementManager.recordFailure(
            this.state.currentLevel,
            summary && summary.failureReason
          );
          this.hydrateAchievementState();
        }
        this.triggerGameOver();
      }
    }

    triggerGameOver() {
      if (this.state.currentScreen === this.config.SCREENS.GAMEPLAY) {
        this.transitionTo(this.config.SCREENS.GAME_OVER);
      }
    }

    setSettingsOpen(isOpen) {
      const next = Boolean(isOpen);
      if (
        next &&
        (this.state.levelCompleted ||
          this.state.completionTriggered ||
          this.state.isThermalFailed ||
          this.state.currentScreen === this.config.SCREENS.LEVEL_COMPLETE ||
          this.state.currentScreen === this.config.SCREENS.GAME_OVER)
      ) {
        return;
      }
      if (this.state.isSettingsOpen === next) {
        return;
      }
      if (!next) {
        this.state.isResetConfirmOpen = false;
      } else {
        this.state.isAchievementsOpen = false;
      }
      this.state.isSettingsOpen = next;
      if (this.scene && typeof this.scene.setGameplayActive === 'function') {
        this.scene.setGameplayActive(
          this.state.currentScreen === this.config.SCREENS.GAMEPLAY &&
            !this.state.isPaused &&
            !next
        );
      }
      if (this.audio) {
        this.audio.setPaused(
          this.state.currentScreen !== this.config.SCREENS.GAMEPLAY ||
            this.state.isPaused ||
            next
        );
      }
      if (this.tutorialManager && this.tutorialManager.isActive()) {
        this.tutorialManager.setPaused(Boolean(this.state.isPaused || next));
        this.hydrateTutorialState(false);
      }
      if (next && this.scene) {
        this.scene.cancelDrag();
      }
      if (this.input) {
        this.input.resetTransientState();
        this.input.setCursor('default');
      }
      this.notifyStateChange();
    }

    updateSetting(key, value) {
      if (!(key in this.state.settings)) {
        return;
      }
      if (key === 'masterVolume' || key === 'musicVolume' || key === 'effectsVolume') {
        const num = Number(value);
        if (!Number.isFinite(num)) return;
        this.state.settings[key] = Math.max(0, Math.min(1, Number(num.toFixed(3))));
      } else {
        this.state.settings[key] = Boolean(value);
      }
      if (this.settingsManager) {
        const persisted = this.settingsManager.saveSettings(this.state.settings);
        this.state.settings = { ...persisted };
      }
      if (this.audio && typeof this.audio.applySettings === 'function') {
        this.audio.applySettings(this.state.settings);
      }
      this.notifyStateChange();
    }

    handleEscapeKey() {
      if (this.state.isResetConfirmOpen) {
        this.setResetConfirmOpen(false);
        return;
      }
      if (this.state.isAchievementsOpen) {
        this.setAchievementsOpen(false);
        return;
      }
      if (this.state.isSettingsOpen) {
        this.setSettingsOpen(false);
        return;
      }
      if (this.state.isChamberIntroOpen) {
        this.closeChamberIntro();
        return;
      }
      if (this.state.isWelcomeOpen) {
        this.skipTutorial();
        return;
      }

      const SCREENS = this.config.SCREENS;
      switch (this.state.currentScreen) {
        case SCREENS.GAMEPLAY:
          if (this.state.levelCompleted || this.state.completionTriggered) {
            return;
          }
          if (this.scene && this.scene.handleEscape()) {
            this.syncGameplayTelemetry(false);
            return;
          }
          this.transitionTo(SCREENS.PAUSED);
          break;
        case SCREENS.PAUSED:
          this.transitionTo(SCREENS.GAMEPLAY);
          break;
        case SCREENS.LEVEL_SELECT:
        case SCREENS.LEVEL_COMPLETE:
        case SCREENS.GAME_OVER:
          this.transitionTo(SCREENS.MAIN_MENU);
          break;
      }
    }

    handleVisibilityChange() {
      if (document.hidden) {
        this.lastTimestamp = 0;
        if (this.input) {
          this.input.resetTransientState();
        }
      }
    }

    /* =========================================================
       Structured Game Loop
       ========================================================= */
    startLoop() {
      if (this.isLoopRunning || this.animationFrameId !== null) {
        return;
      }
      this.isLoopRunning = true;
      this.lastTimestamp = 0;
      this.animationFrameId = requestAnimationFrame(this.boundHandleFrame);
    }

    stopLoop() {
      if (this.animationFrameId !== null) {
        cancelAnimationFrame(this.animationFrameId);
        this.animationFrameId = null;
      }
      this.isLoopRunning = false;
      this.lastTimestamp = 0;
    }

    handleFrame(timestamp) {
      if (!this.isLoopRunning) {
        return;
      }

      let deltaTime = 0;
      if (this.lastTimestamp > 0) {
        const rawDelta = (timestamp - this.lastTimestamp) / 1000;
        if (rawDelta > 0) {
          deltaTime = Math.min(rawDelta, this.config.LOOP.MAX_DELTA_TIME);
        }
      }
      this.lastTimestamp = timestamp;

      this.update(deltaTime);
      this.render(this.ctx);

      if (this.isLoopRunning) {
        this.animationFrameId = requestAnimationFrame(this.boundHandleFrame);
      }
    }

    // Alias retained for callers referencing handlerFrame
    handlerFrame(timestamp) {
      this.handleFrame(timestamp);
    }

    update(deltaTime) {
      const SCREENS = this.config.SCREENS;

      if (!this.state.isPaused) {
        this.elapsedTime += deltaTime;
        this.updateAmbientParticles(deltaTime);
      }

      if (
        this.scene &&
        this.state.currentScreen === SCREENS.GAMEPLAY &&
        !this.state.isPaused &&
        !this.state.isSettingsOpen &&
        !this.state.isAchievementsOpen &&
        !this.state.isResetConfirmOpen
      ) {
        if (this.tutorialManager && this.tutorialManager.isActive()) {
          this.tutorialManager.update(deltaTime);
          if (typeof this.scene.setTutorialGuidance === 'function') {
            this.scene.setTutorialGuidance(this.tutorialManager.getState());
          }
        }
        this.scene.updateGameplay(deltaTime, this.input);
        this.syncGameplayTelemetry(false);
      }

      if (this.input) {
        this.input.endFrame();
      }
    }

    /* =========================================================
       Canvas Setup & Pre-Cached Static Assets
       ========================================================= */
    scheduleResize() {
      if (this._resizeRafId !== null) return;
      this._resizeRafId = requestAnimationFrame(() => {
        this._resizeRafId = null;
        this.resizeCanvas(false);
      });
    }

    resizeCanvas(force) {
      if (!this.canvas || !this.ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, this.config.CANVAS.MAX_DPR);
      const { LOGICAL_WIDTH, LOGICAL_HEIGHT } = this.config.CANVAS;
      const targetW = LOGICAL_WIDTH * dpr;
      const targetH = LOGICAL_HEIGHT * dpr;

      if (
        !force &&
        this._lastCanvasDpr === dpr &&
        this.canvas.width === targetW &&
        this.canvas.height === targetH
      ) {
        return;
      }

      this._lastCanvasDpr = dpr;
      this.canvas.width = targetW;
      this.canvas.height = targetH;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      if (this.scene && this.scene.isInitialized) {
        this.scene.handleViewportResize();
      }
    }

    createOffscreenCanvas(width, height) {
      const offscreen = document.createElement('canvas');
      offscreen.width = width;
      offscreen.height = height;
      return offscreen;
    }

    initRenderCaches() {
      const { LOGICAL_WIDTH: w, LOGICAL_HEIGHT: h } = this.config.CANVAS;
      const p = this.config.PALETTE;

      // 1. Pre-render Background Layer
      const bgCanvas = this.createOffscreenCanvas(w, h);
      const bgCtx = bgCanvas.getContext('2d');
      const bgGrad = bgCtx.createLinearGradient(0, 0, 0, h);
      bgGrad.addColorStop(0, p.navyMid);
      bgGrad.addColorStop(0.55, p.navyDeep);
      bgGrad.addColorStop(1, p.chasmFloor);
      bgCtx.fillStyle = bgGrad;
      bgCtx.fillRect(0, 0, w, h);

      const cyanGlow = bgCtx.createRadialGradient(w * 0.2, h * 0.48, 10, w * 0.2, h * 0.48, 340);
      cyanGlow.addColorStop(0, 'rgba(34, 211, 238, 0.08)');
      cyanGlow.addColorStop(1, 'rgba(34, 211, 238, 0)');
      bgCtx.fillStyle = cyanGlow;
      bgCtx.fillRect(0, 0, w, h);

      const tungstenGlow = bgCtx.createRadialGradient(w * 0.82, h * 0.52, 10, w * 0.82, h * 0.52, 320);
      tungstenGlow.addColorStop(0, 'rgba(245, 158, 11, 0.075)');
      tungstenGlow.addColorStop(1, 'rgba(245, 158, 11, 0)');
      bgCtx.fillStyle = tungstenGlow;
      bgCtx.fillRect(0, 0, w, h);

      const purpleGlow = bgCtx.createRadialGradient(w * 0.5, h * 0.14, 10, w * 0.5, h * 0.14, 300);
      purpleGlow.addColorStop(0, 'rgba(139, 92, 246, 0.07)');
      purpleGlow.addColorStop(1, 'rgba(139, 92, 246, 0)');
      bgCtx.fillStyle = purpleGlow;
      bgCtx.fillRect(0, 0, w, h);
      this.caches.background = bgCanvas;

      // 2. Pre-render Calibration Grid
      const gridCanvas = this.createOffscreenCanvas(w, h);
      const gridCtx = gridCanvas.getContext('2d');
      const step = this.config.CANVAS.GRID_SIZE;
      const halfStep = step / 2;

      gridCtx.lineWidth = 1;
      gridCtx.strokeStyle = p.gridSubLine;
      gridCtx.beginPath();
      for (let x = halfStep; x < w; x += step) {
        gridCtx.moveTo(x, 0);
        gridCtx.lineTo(x, h);
      }
      for (let y = halfStep; y < h; y += step) {
        gridCtx.moveTo(0, y);
        gridCtx.lineTo(w, y);
      }
      gridCtx.stroke();

      gridCtx.strokeStyle = p.gridLine;
      gridCtx.beginPath();
      for (let x = 0; x <= w; x += step) {
        gridCtx.moveTo(x, 0);
        gridCtx.lineTo(x, h);
      }
      for (let y = 0; y <= h; y += step) {
        gridCtx.moveTo(0, y);
        gridCtx.lineTo(w, y);
      }
      gridCtx.stroke();
      this.caches.grid = gridCanvas;

      // 3. Pre-render Static Chasm & Vacuum Tube Housing Layer
      const envCanvas = this.createOffscreenCanvas(w, h);
      const envCtx = envCanvas.getContext('2d');
      const chasmLeft = w * 0.28;
      const chasmRight = w * 0.72;

      const chasmGrad = envCtx.createLinearGradient(0, h * 0.18, 0, h);
      chasmGrad.addColorStop(0, 'rgba(4, 7, 15, 0.15)');
      chasmGrad.addColorStop(0.5, 'rgba(4, 7, 15, 0.55)');
      chasmGrad.addColorStop(1, 'rgba(2, 4, 10, 0.9)');
      envCtx.fillStyle = chasmGrad;
      envCtx.fillRect(chasmLeft, 0, chasmRight - chasmLeft, h);

      envCtx.fillStyle = 'rgba(16, 23, 38, 0.58)';
      envCtx.fillRect(0, h * 0.18, chasmLeft, h * 0.64);
      envCtx.fillRect(chasmRight, h * 0.18, w - chasmRight, h * 0.64);

      envCtx.strokeStyle = p.chasmEdge;
      envCtx.lineWidth = 1.5;
      envCtx.beginPath();
      envCtx.moveTo(chasmLeft, h * 0.14);
      envCtx.lineTo(chasmLeft, h * 0.86);
      envCtx.moveTo(chasmRight, h * 0.14);
      envCtx.lineTo(chasmRight, h * 0.86);
      envCtx.stroke();

      envCtx.strokeStyle = 'rgba(148, 163, 184, 0.24)';
      envCtx.lineWidth = 1.5;
      for (let i = 0; i < this.tubeNodes.length; i++) {
        const node = this.tubeNodes[i];
        envCtx.beginPath();
        envCtx.arc(node.x, node.y, 12, 0, Math.PI * 2);
        envCtx.stroke();
        envCtx.beginPath();
        envCtx.arc(node.x, node.y, 17, -0.45, 0.45);
        envCtx.stroke();
      }

      envCtx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
      envCtx.lineWidth = 1;
      envCtx.beginPath();
      envCtx.moveTo(chasmLeft - 28, h * 0.16);
      envCtx.lineTo(chasmLeft - 28, h * 0.84);
      envCtx.moveTo(chasmRight + 28, h * 0.16);
      envCtx.lineTo(chasmRight + 28, h * 0.84);
      envCtx.stroke();

      envCtx.strokeStyle = 'rgba(139, 92, 246, 0.22)';
      envCtx.lineWidth = 1;
      envCtx.setLineDash([6, 10]);
      envCtx.beginPath();
      envCtx.moveTo(chasmLeft + 16, h * 0.5);
      envCtx.lineTo(chasmRight - 16, h * 0.5);
      envCtx.stroke();
      this.caches.environment = envCanvas;

      // 4. Pre-render Filament Glow Sprites (64x64)
      this.caches.cyanGlow = this.createGlowSprite('34, 211, 238');
      this.caches.tungstenGlow = this.createGlowSprite('245, 158, 11');
    }

    createGlowSprite(rgb) {
      const size = 64;
      const half = size / 2;
      const sprite = this.createOffscreenCanvas(size, size);
      const sCtx = sprite.getContext('2d');

      const grad = sCtx.createRadialGradient(half, half, 1, half, half, 26);
      grad.addColorStop(0, `rgba(${rgb}, 0.55)`);
      grad.addColorStop(1, `rgba(${rgb}, 0)`);
      sCtx.fillStyle = grad;
      sCtx.beginPath();
      sCtx.arc(half, half, 26, 0, Math.PI * 2);
      sCtx.fill();

      sCtx.fillStyle = `rgba(${rgb}, 0.88)`;
      sCtx.beginPath();
      sCtx.arc(half, half, 3.5, 0, Math.PI * 2);
      sCtx.fill();

      return sprite;
    }

    createTubeNodeDefinitions() {
      const { LOGICAL_WIDTH: w, LOGICAL_HEIGHT: h } = this.config.CANVAS;
      const chasmLeft = w * 0.28;
      const chasmRight = w * 0.72;

      return [
        { x: chasmLeft - 28, y: h * 0.28, isWarm: true },
        { x: chasmLeft - 28, y: h * 0.72, isWarm: false },
        { x: chasmRight + 28, y: h * 0.28, isWarm: false },
        { x: chasmRight + 28, y: h * 0.72, isWarm: true },
      ];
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
          fillStyle: i % 5 === 0
            ? `rgba(245, 158, 11, ${(0.15 + Math.random() * 0.35).toFixed(3)})`
            : `rgba(56, 189, 248, ${(0.15 + Math.random() * 0.35).toFixed(3)})`,
        });
      }

      return particles;
    }

    updateAmbientParticles(dt) {
      if (!this.state.settings.ambientEffects || dt <= 0) return;

      const { LOGICAL_WIDTH, LOGICAL_HEIGHT } = this.config.CANVAS;
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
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

    /* =========================================================
       5-Layer Rendering Pipeline
       ========================================================= */
    render(context) {
      const ctx = context || this.ctx;
      if (!ctx) return;

      // Layer 1: Laboratory background
      this.renderBackgroundLayer(ctx);

      // Layer 2: Laboratory environment
      this.renderEnvironmentLayer(ctx);

      // Layer 3: Gameplay objects layer
      this.renderGameplayObjectsLayer(ctx);

      // Layer 4: Effects layer
      this.renderEffectsLayer(ctx);

      // Layer 5: HUD layer
      this.renderHudLayer(ctx);
    }

    renderBackgroundLayer(ctx) {
      if (this.caches.background) {
        ctx.drawImage(this.caches.background, 0, 0);
      }
    }

    renderEnvironmentLayer(ctx) {
      if (this.scene && this.isGameplayViewportActive() && this.scene.isInitialized) {
        if (this.state.settings.showGrid && this.caches.grid) {
          ctx.drawImage(this.caches.grid, 0, 0);
        }
        this.scene.renderEnvironment(ctx, this.state.settings, this.elapsedTime);
        return;
      }

      if (this.state.settings.showGrid && this.caches.grid) {
        ctx.drawImage(this.caches.grid, 0, 0);
      }

      if (this.caches.environment) {
        ctx.drawImage(this.caches.environment, 0, 0);
      }

      const pulse = this.state.settings.ambientEffects
        ? 0.65 + 0.35 * Math.sin(this.elapsedTime * 1.8)
        : 0.75;

      const prevAlpha = ctx.globalAlpha;
      ctx.globalAlpha = pulse;
      for (let i = 0; i < this.tubeNodes.length; i++) {
        const node = this.tubeNodes[i];
        const sprite = node.isWarm ? this.caches.tungstenGlow : this.caches.cyanGlow;
        if (sprite) {
          ctx.drawImage(sprite, node.x - 32, node.y - 32);
        }
      }
      ctx.globalAlpha = prevAlpha;
    }

    isGameplayViewportActive() {
      const s = this.state.currentScreen;
      const SCREENS = this.config.SCREENS;
      return (
        s === SCREENS.GAMEPLAY ||
        s === SCREENS.PAUSED ||
        s === SCREENS.LEVEL_COMPLETE ||
        s === SCREENS.GAME_OVER
      );
    }

    renderGameplayObjectsLayer(ctx) {
      if (this.scene && this.isGameplayViewportActive()) {
        this.scene.renderGameplay(ctx);
      }
    }

    renderEffectsLayer(ctx) {
      if (this.state.settings.ambientEffects) {
        let lastFill = '';
        for (let i = 0; i < this.particles.length; i++) {
          const p = this.particles[i];
          if (p.fillStyle !== lastFill) {
            ctx.fillStyle = p.fillStyle;
            lastFill = p.fillStyle;
          }
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (this.scene && this.isGameplayViewportActive()) {
        this.scene.renderEffects(ctx);
      }
    }

    renderHudLayer(ctx) {
      if (this.scene && this.state.currentScreen === this.config.SCREENS.GAMEPLAY) {
        this.scene.renderHud(ctx);
      }
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { GameEngine };
  }

  if (global) {
    global.LaserViaduct = global.LaserViaduct || {};
    global.LaserViaduct.GameEngine = GameEngine;
  }
})(typeof window !== 'undefined' ? window : globalThis);
