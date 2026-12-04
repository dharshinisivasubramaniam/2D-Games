/**
 * Laser Viaduct — UI Controller
 * Manages DOM screen transitions, level cards, HUD telemetry, and modal overlays.
 */
(function (global) {
  'use strict';

  const LOCK_ICON_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>' +
    '<path d="M7 11V7a5 5 0 0 1 10 0v4"></path>' +
    '</svg>';

  const UNLOCKED_ICON_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<circle cx="12" cy="12" r="4"></circle>' +
    '</svg>';

  const COMPLETED_ICON_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
    '<polyline points="20 6 9 17 4 12"></polyline>' +
    '</svg>';

  class UIController {
    constructor(config, handlers) {
      this.config = config;
      this.handlers = handlers;
      this.elements = this.cacheElements();
      this.lastRenderedLevelSignature = '';
      this.lastBumperControlsMode = '';
      this.lastTutorialKeysSig = '';
      this.listenersBound = false;
      this.bindEvents();
      this.setFooterMetadata();
    }

    cacheElements() {
      return {
        menuScreen: document.getElementById('menu-screen'),
        gameHud: document.getElementById('game-hud'),
        hudHints: document.getElementById('hud-hints'),
        pauseScreen: document.getElementById('pause-screen'),
        levelCompleteScreen: document.getElementById('level-complete-screen'),
        gameOverScreen: document.getElementById('game-over-screen'),
        settingsModal: document.getElementById('settings-modal'),
        levelSection: document.querySelector('.level-section'),
        levelGrid: document.getElementById('level-grid'),
        unlockedCounter: document.getElementById('unlocked-counter'),
        hudLevel: document.getElementById('hud-level'),
        hudScore: document.getElementById('hud-score'),
        hudChamberTitle: document.getElementById('hud-chamber-title'),
        hudTargetStatus: document.getElementById('hud-target-status'),
        hudTargetText: document.getElementById('hud-target-text'),
        hudThermalStatus: document.getElementById('hud-thermal-status'),
        hudThermalState: document.getElementById('hud-thermal-state'),
        hudThermalValue: document.getElementById('hud-thermal-value'),
        hudThermalFill: document.getElementById('hud-thermal-fill'),
        hudEmitterPanel: document.getElementById('hud-emitter-panel'),
        hudEmitterDirection: document.getElementById('hud-emitter-direction'),
        hudEmitterAngle: document.getElementById('hud-emitter-angle'),
        hudBumperPanel: document.getElementById('hud-bumper-panel'),
        hudBumperLock: document.getElementById('hud-bumper-lock'),
        hudBumperId: document.getElementById('hud-bumper-id'),
        hudBumperAngle: document.getElementById('hud-bumper-angle'),
        hudBumperStatus: document.getElementById('hud-bumper-status'),
        hudBumperControls: document.getElementById('hud-bumper-controls'),
        hudProgressCompleted: document.getElementById('hud-progress-completed'),
        hudProgressChamber: document.getElementById('hud-progress-chamber'),
        completeEyebrow: document.getElementById('complete-eyebrow'),
        completeTitle: document.getElementById('complete-title'),
        completeChamberLabel: document.getElementById('complete-chamber-label'),
        completeStatusText: document.getElementById('complete-status-text'),
        completeUnlockBanner: document.getElementById('complete-unlock-banner'),
        completeUnlockTag: document.getElementById('complete-unlock-tag'),
        completeUnlockText: document.getElementById('complete-unlock-text'),
        completeFinalScore: document.getElementById('complete-final-score'),
        completeMoves: document.getElementById('complete-moves'),
        completeRotations: document.getElementById('complete-rotations'),
        gameOverDesc: document.getElementById('game-over-desc'),
        gameOverTemp: document.getElementById('game-over-temp'),
        resetConfirmModal: document.getElementById('reset-confirm-modal'),
        btnResetProgress: document.getElementById('btn-reset-progress'),
        btnConfirmReset: document.getElementById('btn-confirm-reset'),
        btnCancelReset: document.getElementById('btn-cancel-reset'),
        footerVersion: document.getElementById('footer-version'),
        footerPhase: document.getElementById('footer-phase'),
        btnPlay: document.getElementById('btn-play'),
        btnSettings: document.getElementById('btn-settings'),
        btnCloseSettings: document.getElementById('btn-close-settings'),
        btnDoneSettings: document.getElementById('btn-done-settings'),
        btnPause: document.getElementById('btn-pause'),
        btnBackMenu: document.getElementById('btn-back-menu'),
        btnResume: document.getElementById('btn-resume'),
        btnPauseMenu: document.getElementById('btn-pause-menu'),
        btnReplayLevel: document.getElementById('btn-replay-level'),
        btnNextLevel: document.getElementById('btn-next-level'),
        btnCompleteMenu: document.getElementById('btn-complete-menu'),
        btnRetryLevel: document.getElementById('btn-retry-level'),
        btnGameOverMenu: document.getElementById('btn-gameover-menu'),
        toggleGrid: document.getElementById('toggle-grid'),
        toggleAmbient: document.getElementById('toggle-ambient'),
        toggleAudio: document.getElementById('toggle-audio'),
        toggleMute: document.getElementById('toggle-mute'),
        toggleAmbientAudio: document.getElementById('toggle-ambient-audio'),
        sliderMasterVolume: document.getElementById('slider-master-volume'),
        valMasterVolume: document.getElementById('val-master-volume'),
        sliderMusicVolume: document.getElementById('slider-music-volume'),
        valMusicVolume: document.getElementById('val-music-volume'),
        sliderSfxVolume: document.getElementById('slider-sfx-volume'),
        valSfxVolume: document.getElementById('val-sfx-volume'),
      };
    }

    bindEvents() {
      if (this.listenersBound) return;
      this.listenersBound = true;
      const el = this.elements;

      el.btnPlay.addEventListener('click', () => {
        this.handlers.onPlay();
      });

      el.btnSettings.addEventListener('click', () => {
        this.handlers.onSettingsVisibilityChange(true);
      });

      el.btnCloseSettings.addEventListener('click', () => {
        this.handlers.onSettingsVisibilityChange(false);
      });

      el.btnDoneSettings.addEventListener('click', () => {
        this.handlers.onSettingsVisibilityChange(false);
      });

      el.settingsModal.addEventListener('click', (event) => {
        if (event.target === el.settingsModal) {
          this.handlers.onSettingsVisibilityChange(false);
        }
      });

      el.btnPause.addEventListener('click', () => {
        this.handlers.onTogglePause();
      });

      el.btnResume.addEventListener('click', () => {
        this.handlers.onTogglePause();
      });

      el.btnBackMenu.addEventListener('click', () => {
        this.handlers.onReturnToMenu();
      });

      el.btnPauseMenu.addEventListener('click', () => {
        this.handlers.onReturnToMenu();
      });

      if (el.btnReplayLevel) {
        el.btnReplayLevel.addEventListener('click', () => {
          this.handlers.onRetryLevel();
        });
      }

      if (el.btnNextLevel) {
        el.btnNextLevel.addEventListener('click', () => {
          if (!el.btnNextLevel.disabled && this.handlers.onNextLevel) {
            this.handlers.onNextLevel();
          }
        });
      }

      if (el.btnResetProgress) {
        el.btnResetProgress.addEventListener('click', () => {
          if (this.handlers.onResetConfirmChange) {
            this.handlers.onResetConfirmChange(true);
          }
        });
      }

      if (el.btnConfirmReset) {
        el.btnConfirmReset.addEventListener('click', () => {
          if (this.handlers.onConfirmResetProgress) {
            this.handlers.onConfirmResetProgress();
          }
        });
      }

      if (el.btnCancelReset) {
        el.btnCancelReset.addEventListener('click', () => {
          if (this.handlers.onResetConfirmChange) {
            this.handlers.onResetConfirmChange(false);
          }
        });
      }

      if (el.resetConfirmModal) {
        el.resetConfirmModal.addEventListener('click', (event) => {
          if (event.target === el.resetConfirmModal && this.handlers.onResetConfirmChange) {
            this.handlers.onResetConfirmChange(false);
          }
        });
      }

      if (el.btnCompleteMenu) {
        el.btnCompleteMenu.addEventListener('click', () => {
          this.handlers.onReturnToMenu();
        });
      }

      if (el.btnRetryLevel) {
        el.btnRetryLevel.addEventListener('click', () => {
          this.handlers.onRetryLevel();
        });
      }

      if (el.btnGameOverMenu) {
        el.btnGameOverMenu.addEventListener('click', () => {
          this.handlers.onReturnToMenu();
        });
      }

      el.toggleGrid.addEventListener('change', (event) => {
        if (this.handlers.onUiSound) this.handlers.onUiSound('ui_click');
        this.handlers.onSettingChange('showGrid', event.target.checked);
      });

      el.toggleAmbient.addEventListener('change', (event) => {
        if (this.handlers.onUiSound) this.handlers.onUiSound('ui_click');
        this.handlers.onSettingChange('ambientEffects', event.target.checked);
      });

      el.toggleAudio.addEventListener('change', (event) => {
        this.handlers.onSettingChange('audioEnabled', event.target.checked);
        if (event.target.checked && this.handlers.onUiSound) {
          this.handlers.onUiSound('ui_click');
        }
      });

      if (el.toggleMute) {
        el.toggleMute.addEventListener('change', (event) => {
          this.handlers.onSettingChange('muted', event.target.checked);
          if (!event.target.checked && this.handlers.onUiSound) {
            this.handlers.onUiSound('ui_click');
          }
        });
      }

      if (el.toggleAmbientAudio) {
        el.toggleAmbientAudio.addEventListener('change', (event) => {
          if (this.handlers.onUiSound) this.handlers.onUiSound('ui_click');
          this.handlers.onSettingChange('ambientAudio', event.target.checked);
        });
      }

      const bindVolumeSlider = (sliderEl, settingKey) => {
        if (!sliderEl) return;
        const onSlide = (event) => {
          const val = Math.max(0, Math.min(1, Number(event.target.value) / 100));
          this.handlers.onSettingChange(settingKey, val);
        };
        sliderEl.addEventListener('input', onSlide);
        sliderEl.addEventListener('change', onSlide);
      };

      bindVolumeSlider(el.sliderMasterVolume, 'masterVolume');
      bindVolumeSlider(el.sliderMusicVolume, 'musicVolume');
      bindVolumeSlider(el.sliderSfxVolume, 'effectsVolume');

      this.cacheOnboardingElements();
      this.bindOnboardingEvents();
    }

    cacheOnboardingElements() {
      const el = this.elements;
      el.btnReplayTutorial = document.getElementById('btn-replay-tutorial');
      el.welcomeScreen = document.getElementById('welcome-screen');
      el.btnStartTraining = document.getElementById('btn-start-training');
      el.btnSkipTraining = document.getElementById('btn-skip-training');
      el.chamberIntroScreen = document.getElementById('chamber-intro-screen');
      el.introChamberCode = document.getElementById('intro-chamber-code');
      el.introChamberTitle = document.getElementById('intro-chamber-title');
      el.introDifficultyBadge = document.getElementById('intro-difficulty-badge');
      el.introDifficultyDesc = document.getElementById('intro-difficulty-desc');
      el.introStatGrid = document.getElementById('intro-stat-grid');
      el.introStatOptics = document.getElementById('intro-stat-optics');
      el.introStatAnodes = document.getElementById('intro-stat-anodes');
      el.introStatRoute = document.getElementById('intro-stat-route');
      el.introObjective = document.getElementById('intro-objective');
      el.introMechanic = document.getElementById('intro-mechanic');
      el.toggleIntroSkipFuture = document.getElementById('toggle-intro-skip-future');
      el.btnStartChamber = document.getElementById('btn-start-chamber');
      el.btnSkipChamberIntro = document.getElementById('btn-skip-chamber-intro');
      el.hudTutorialPanel = document.getElementById('hud-tutorial-panel');
      el.hudTutorialBadge = document.getElementById('hud-tutorial-badge');
      el.hudTutorialTitle = document.getElementById('hud-tutorial-title');
      el.hudTutorialInstruction = document.getElementById('hud-tutorial-instruction');
      el.hudTutorialAction = document.getElementById('hud-tutorial-action');
      el.hudTutorialKeys = document.getElementById('hud-tutorial-keys');
      el.btnTutorialContinue = document.getElementById('btn-tutorial-continue');
      el.btnTutorialSkipStep = document.getElementById('btn-tutorial-skip-step');
      el.btnTutorialExit = document.getElementById('btn-tutorial-exit');
      el.tutorialCompleteScreen = document.getElementById('tutorial-complete-screen');
      el.btnTutorialToCh01 = document.getElementById('btn-tutorial-to-ch01');
      el.btnTutorialReplay = document.getElementById('btn-tutorial-replay');
      el.btnTutorialMenu = document.getElementById('btn-tutorial-menu');
      el.toggleChamberIntros = document.getElementById('toggle-chamber-intros');
      el.btnSettingsReplayTutorial = document.getElementById('btn-settings-replay-tutorial');
      el.btnHint = document.getElementById('btn-hint');
      el.hudHintToast = document.getElementById('hud-hint-toast');
      el.hudHintText = document.getElementById('hud-hint-text');
      el.btnDismissHint = document.getElementById('btn-dismiss-hint');
      el.btnAchievements = document.getElementById('btn-achievements');
      el.btnCompleteAchievements = document.getElementById('btn-complete-achievements');
      el.completeAchievementBanner = document.getElementById('complete-achievement-banner');
      el.completeAchievementText = document.getElementById('complete-achievement-text');
      el.achievementsModal = document.getElementById('achievements-modal');
      el.btnCloseAchievements = document.getElementById('btn-close-achievements');
      el.btnDoneAchievements = document.getElementById('btn-done-achievements');
      el.achSummaryBadge = document.getElementById('ach-summary-badge');
      el.achProgressFill = document.getElementById('ach-progress-fill');
      el.statCompleted = document.getElementById('stat-completed');
      el.statAttempts = document.getElementById('stat-attempts');
      el.statFailures = document.getElementById('stat-failures');
      el.statHints = document.getElementById('stat-hints');
      el.statCleanSolves = document.getElementById('stat-clean-solves');
      el.statTotalScore = document.getElementById('stat-total-score');
      el.statsBestScoresRow = document.getElementById('stats-best-scores-row');
      el.achievementsGrid = document.getElementById('achievements-grid');
      this.lastRenderedAchievementsSignature = '';
    }

    bindOnboardingEvents() {
      const el = this.elements;

      if (el.btnReplayTutorial) {
        el.btnReplayTutorial.addEventListener('click', () => {
          if (this.handlers.onUiSound) this.handlers.onUiSound('ui_click');
          if (this.handlers.onReplayTutorial) this.handlers.onReplayTutorial();
        });
      }

      if (el.btnStartTraining) {
        el.btnStartTraining.addEventListener('click', () => {
          if (this.handlers.onUiSound) this.handlers.onUiSound('ui_click');
          if (this.handlers.onStartTutorial) this.handlers.onStartTutorial();
        });
      }

      if (el.btnSkipTraining) {
        el.btnSkipTraining.addEventListener('click', () => {
          if (this.handlers.onUiSound) this.handlers.onUiSound('ui_click');
          if (this.handlers.onSkipTutorial) this.handlers.onSkipTutorial();
        });
      }

      if (el.btnStartChamber) {
        el.btnStartChamber.addEventListener('click', () => {
          if (this.handlers.onUiSound) this.handlers.onUiSound('ui_click');
          const skipFuture = Boolean(
            el.toggleIntroSkipFuture && el.toggleIntroSkipFuture.checked
          );
          if (this.handlers.onStartChamberFromIntro) {
            this.handlers.onStartChamberFromIntro(skipFuture);
          }
        });
      }

      if (el.btnSkipChamberIntro) {
        el.btnSkipChamberIntro.addEventListener('click', () => {
          if (this.handlers.onUiSound) this.handlers.onUiSound('ui_click');
          if (this.handlers.onCloseChamberIntro) this.handlers.onCloseChamberIntro();
        });
      }

      if (el.btnTutorialContinue) {
        el.btnTutorialContinue.addEventListener('click', () => {
          if (this.handlers.onUiSound) this.handlers.onUiSound('ui_click');
          if (this.handlers.onContinueTutorialStep) this.handlers.onContinueTutorialStep();
        });
      }

      if (el.btnTutorialSkipStep) {
        el.btnTutorialSkipStep.addEventListener('click', () => {
          if (this.handlers.onUiSound) this.handlers.onUiSound('ui_click');
          if (this.handlers.onSkipTutorialStep) this.handlers.onSkipTutorialStep();
        });
      }

      if (el.btnTutorialExit) {
        el.btnTutorialExit.addEventListener('click', () => {
          if (this.handlers.onUiSound) this.handlers.onUiSound('ui_click');
          if (this.handlers.onExitTutorial) this.handlers.onExitTutorial();
        });
      }

      if (el.btnTutorialToCh01) {
        el.btnTutorialToCh01.addEventListener('click', () => {
          if (this.handlers.onUiSound) this.handlers.onUiSound('ui_click');
          if (this.handlers.onFinishTutorialToChamber) {
            this.handlers.onFinishTutorialToChamber();
          }
        });
      }

      if (el.btnTutorialReplay) {
        el.btnTutorialReplay.addEventListener('click', () => {
          if (this.handlers.onUiSound) this.handlers.onUiSound('ui_click');
          if (this.handlers.onReplayTutorial) this.handlers.onReplayTutorial();
        });
      }

      if (el.btnTutorialMenu) {
        el.btnTutorialMenu.addEventListener('click', () => {
          if (this.handlers.onUiSound) this.handlers.onUiSound('ui_click');
          if (this.handlers.onExitTutorial) this.handlers.onExitTutorial();
        });
      }

      if (el.toggleChamberIntros) {
        el.toggleChamberIntros.addEventListener('change', (event) => {
          if (this.handlers.onUiSound) this.handlers.onUiSound('ui_click');
          this.handlers.onSettingChange('showChamberIntros', event.target.checked);
        });
      }

      if (el.btnSettingsReplayTutorial) {
        el.btnSettingsReplayTutorial.addEventListener('click', () => {
          if (this.handlers.onUiSound) this.handlers.onUiSound('ui_click');
          if (this.handlers.onReplayTutorial) this.handlers.onReplayTutorial();
        });
      }

      if (el.btnHint) {
        el.btnHint.addEventListener('click', () => {
          if (this.handlers.onRequestHint) this.handlers.onRequestHint();
        });
      }

      if (el.btnDismissHint) {
        el.btnDismissHint.addEventListener('click', () => {
          if (this.handlers.onDismissHint) this.handlers.onDismissHint();
        });
      }

      if (el.btnAchievements) {
        el.btnAchievements.addEventListener('click', () => {
          if (this.handlers.onAchievementsVisibilityChange) {
            this.handlers.onAchievementsVisibilityChange(true);
          }
        });
      }

      if (el.btnCompleteAchievements) {
        el.btnCompleteAchievements.addEventListener('click', () => {
          if (this.handlers.onAchievementsVisibilityChange) {
            this.handlers.onAchievementsVisibilityChange(true);
          }
        });
      }

      if (el.btnCloseAchievements) {
        el.btnCloseAchievements.addEventListener('click', () => {
          if (this.handlers.onAchievementsVisibilityChange) {
            this.handlers.onAchievementsVisibilityChange(false);
          }
        });
      }

      if (el.btnDoneAchievements) {
        el.btnDoneAchievements.addEventListener('click', () => {
          if (this.handlers.onAchievementsVisibilityChange) {
            this.handlers.onAchievementsVisibilityChange(false);
          }
        });
      }

      if (el.achievementsModal) {
        el.achievementsModal.addEventListener('click', (event) => {
          if (event.target === el.achievementsModal && this.handlers.onAchievementsVisibilityChange) {
            this.handlers.onAchievementsVisibilityChange(false);
          }
        });
      }
    }

    setFooterMetadata() {
      if (this.elements.footerVersion) {
        this.elements.footerVersion.textContent =
          `${this.config.TITLE} v${this.config.VERSION}`;
      }
      if (this.elements.footerPhase) {
        this.elements.footerPhase.textContent = this.config.PHASE_LABEL;
      }
    }

    toggleOverlay(element, isVisible) {
      if (!element) return;
      element.classList.toggle('is-hidden', !isVisible);
      element.setAttribute('aria-hidden', String(!isVisible));
    }

    renderLevels(state) {
      const { levelGrid, unlockedCounter } = this.elements;
      if (!levelGrid) return;

      const completedLevels = Array.isArray(state.completedLevels) ? state.completedLevels : [];
      const bestScores = state.bestScores || {};
      const bestScoreKey = this.config.LEVELS.map(
        (l) => `${l.id}:${bestScores[String(l.id)] || 0}`
      ).join(',');
      const signature = `${state.currentLevel}|${state.unlockedLevels.join(',')}|${completedLevels.join(',')}|${bestScoreKey}`;
      if (signature === this.lastRenderedLevelSignature) {
        return;
      }
      this.lastRenderedLevelSignature = signature;

      levelGrid.innerHTML = '';

      this.config.LEVELS.forEach((level) => {
        const isUnlocked = state.unlockedLevels.includes(level.id);
        const isCompleted = completedLevels.includes(level.id);
        const isSelected = state.currentLevel === level.id;
        const bestScore = bestScores[String(level.id)] || 0;

        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'level-card';
        button.setAttribute('role', 'listitem');
        button.dataset.levelId = String(level.id);

        if (!isUnlocked) {
          button.classList.add('is-locked');
          button.disabled = true;
          button.setAttribute('aria-disabled', 'true');
          button.setAttribute('aria-label', `${level.code} ${level.name} (Locked)`);
        } else {
          button.setAttribute(
            'aria-label',
            `${level.code} ${level.name}${isCompleted ? ' (Completed)' : ''}`
          );
          if (isSelected) {
            button.classList.add('is-selected');
          }
          if (isCompleted) {
            button.classList.add('is-completed');
          }
          button.addEventListener('click', () => {
            this.handlers.onSelectLevel(level.id);
          });
        }

        const badgeIcon = !isUnlocked
          ? LOCK_ICON_SVG
          : (isCompleted ? COMPLETED_ICON_SVG : UNLOCKED_ICON_SVG);
        const statusLabel = !isUnlocked
          ? 'Locked'
          : (isCompleted ? 'Completed' : 'Unlocked');
        const scoreLabel = bestScore > 0 ? `BEST ${String(bestScore).padStart(4, '0')}` : '';

        button.innerHTML = `
          <div class="level-card__top">
            <span class="level-card__code">${level.code}</span>
            <span class="level-card__badge" aria-hidden="true">
              ${badgeIcon}
            </span>
          </div>
          <div>
            <div class="level-card__name">${level.name}</div>
            <div class="level-card__sub">${statusLabel}</div>
            <div class="level-card__meta">
              <span>${level.difficulty || ''}</span>
              ${scoreLabel ? `<span class="level-card__score">${scoreLabel}</span>` : ''}
            </div>
          </div>
        `;

        levelGrid.appendChild(button);
      });

      if (unlockedCounter) {
        unlockedCounter.textContent =
          `${state.unlockedLevels.length} / ${this.config.LEVELS.length} UNLOCKED`;
      }
    }

    sync(state) {
      const SCREENS = this.config.SCREENS;
      const screen = state.currentScreen;

      const isMenuVisible =
        screen === SCREENS.MAIN_MENU || screen === SCREENS.LEVEL_SELECT;
      const isGameplayHudVisible =
        screen === SCREENS.GAMEPLAY ||
        screen === SCREENS.PAUSED ||
        screen === SCREENS.LEVEL_COMPLETE ||
        screen === SCREENS.GAME_OVER;

      this.toggleOverlay(this.elements.menuScreen, isMenuVisible);
      this.toggleOverlay(this.elements.gameHud, isGameplayHudVisible);
      this.toggleOverlay(this.elements.hudHints, screen === SCREENS.GAMEPLAY);
      this.toggleOverlay(this.elements.pauseScreen, screen === SCREENS.PAUSED);
      this.toggleOverlay(this.elements.levelCompleteScreen, screen === SCREENS.LEVEL_COMPLETE);
      this.toggleOverlay(this.elements.gameOverScreen, screen === SCREENS.GAME_OVER);
      this.toggleOverlay(this.elements.settingsModal, state.isSettingsOpen);
      this.toggleOverlay(this.elements.resetConfirmModal, Boolean(state.isResetConfirmOpen));

      if (this.elements.levelSection) {
        this.elements.levelSection.classList.toggle(
          'is-focused',
          screen === SCREENS.LEVEL_SELECT
        );
      }

      this.renderLevels(state);

      const activeLevel =
        this.config.LEVELS.find((lvl) => lvl.id === state.currentLevel) ||
        this.config.LEVELS[0];

      if (this.elements.hudLevel) {
        this.elements.hudLevel.textContent = String(state.currentLevel).padStart(2, '0');
      }
      if (this.elements.hudScore) {
        this.elements.hudScore.textContent = String(state.score).padStart(4, '0');
      }
      if (this.elements.hudChamberTitle && activeLevel) {
        this.elements.hudChamberTitle.textContent =
          `${activeLevel.code} // ${activeLevel.name}`;
      }
      if (this.elements.hudProgressCompleted) {
        const total = this.config.LEVELS.length;
        const done = Array.isArray(state.completedLevels)
          ? state.completedLevels.length
          : (state.totalCompleted || 0);
        this.elements.hudProgressCompleted.textContent = `COMPLETED: ${done} / ${total}`;
      }
      if (this.elements.hudProgressChamber && activeLevel) {
        this.elements.hudProgressChamber.textContent =
          `CURRENT CHAMBER: ${activeLevel.code}`;
      }

      const isTargetConnected = Boolean(state.targetConnected);
      if (this.elements.hudTargetStatus) {
        this.elements.hudTargetStatus.classList.toggle('is-connected', isTargetConnected);
        this.elements.hudTargetStatus.classList.toggle('is-disconnected', !isTargetConnected);
      }
      if (this.elements.hudTargetText) {
        this.elements.hudTargetText.textContent = isTargetConnected
          ? 'TARGET: CONNECTED'
          : 'TARGET: DISCONNECTED';
      }

      const thermalStatus = String(state.thermalStatus || 'NORMAL').toUpperCase();
      const curTemp = Math.round(
        typeof state.anodeTemperature === 'number' ? state.anodeTemperature : 22
      );
      const maxTemp = Math.round(
        typeof state.maxAnodeTemperature === 'number' ? state.maxAnodeTemperature : 100
      );
      const fillPct = Math.max(
        0,
        Math.min(100, Math.round((state.thermalProgress || 0) * 100))
      );

      if (this.elements.hudThermalStatus) {
        this.elements.hudThermalStatus.classList.toggle('is-normal', thermalStatus === 'NORMAL');
        this.elements.hudThermalStatus.classList.toggle('is-warning', thermalStatus === 'WARNING');
        this.elements.hudThermalStatus.classList.toggle('is-critical', thermalStatus === 'CRITICAL');
        this.elements.hudThermalStatus.classList.toggle('is-overheated', thermalStatus === 'OVERHEATED');
      }
      if (this.elements.hudThermalState) {
        this.elements.hudThermalState.textContent = thermalStatus;
      }
      if (this.elements.hudThermalValue) {
        this.elements.hudThermalValue.textContent = `${curTemp}° / ${maxTemp}°C`;
      }
      if (this.elements.hudThermalFill) {
        this.elements.hudThermalFill.style.width = `${fillPct}%`;
      }

      if (this.elements.gameOverDesc && state.thermalFailureReason) {
        this.elements.gameOverDesc.textContent = state.thermalFailureReason;
      }
      if (this.elements.gameOverTemp) {
        this.elements.gameOverTemp.textContent =
          `PEAK: ${curTemp}°C / ${maxTemp}°C // ${thermalStatus}`;
      }

      const isCompletedLock = Boolean(
        state.levelCompleted ||
        state.completionTriggered ||
        state.isThermalFailed ||
        screen === SCREENS.LEVEL_COMPLETE ||
        screen === SCREENS.GAME_OVER
      );

      const isEmitterHudVisible = Boolean(
        screen === SCREENS.GAMEPLAY &&
        !state.isPaused &&
        !state.isSettingsOpen &&
        !isCompletedLock &&
        !state.tutorialActive &&
        state.emitterSelected
      );
      this.toggleOverlay(this.elements.hudEmitterPanel, isEmitterHudVisible);
      if (this.elements.hudEmitterDirection) {
        this.elements.hudEmitterDirection.textContent = String(
          state.emitterDirection || 'RIGHT'
        );
      }
      if (this.elements.hudEmitterAngle) {
        const emitterDeg =
          typeof state.emitterAngleDeg === 'number'
            ? Math.round(state.emitterAngleDeg)
            : 0;
        this.elements.hudEmitterAngle.textContent = `${emitterDeg}°`;
      }

      const isBumperHudVisible = Boolean(
        screen === SCREENS.GAMEPLAY &&
        !state.isPaused &&
        !state.isSettingsOpen &&
        !isCompletedLock &&
        !state.tutorialActive &&
        !state.emitterSelected &&
        state.bumperSelected
      );
      const isBumperLocked = Boolean(state.bumperLocked);
      const rawPlacement = String(state.bumperPlacementStatus || 'READY');
      const isInvalidPlacement =
        !isBumperLocked &&
        rawPlacement !== 'READY' &&
        !rawPlacement.startsWith('VALID');

      this.toggleOverlay(this.elements.hudBumperPanel, isBumperHudVisible);
      if (this.elements.hudBumperPanel) {
        this.elements.hudBumperPanel.classList.toggle('is-locked', isBumperLocked);
        this.elements.hudBumperPanel.classList.toggle('is-invalid', isInvalidPlacement);
      }
      if (this.elements.hudBumperLock) {
        this.elements.hudBumperLock.textContent = isBumperLocked ? 'LOCKED' : 'MOVABLE';
      }
      if (this.elements.hudBumperId) {
        this.elements.hudBumperId.textContent = String(state.bumperId || 'BMP-01');
      }
      if (this.elements.hudBumperAngle) {
        const bDeg =
          typeof state.bumperAngleDeg === 'number' ? Math.round(state.bumperAngleDeg) : 0;
        const outTag =
          state.bumperHasReflection && typeof state.bumperReflectionAngleDeg === 'number'
            ? ` → ${Math.round(state.bumperReflectionAngleDeg)}°`
            : '';
        this.elements.hudBumperAngle.textContent = `${bDeg}°${outTag}`;
      }
      if (this.elements.hudBumperStatus) {
        this.elements.hudBumperStatus.textContent = rawPlacement;
      }
      if (this.elements.hudBumperControls) {
        const nextMode = isBumperLocked ? 'LOCKED' : 'MOVABLE';
        if (this.lastBumperControlsMode !== nextMode) {
          this.lastBumperControlsMode = nextMode;
          this.elements.hudBumperControls.innerHTML = isBumperLocked
            ? 'FIXED MOUNT'
            : '<kbd>R</kbd> <kbd>SHIFT+R</kbd> Rotate';
        }
      }

      if (this.elements.btnPause) {
        this.elements.btnPause.disabled = isCompletedLock;
      }
      if (this.elements.btnSettings) {
        this.elements.btnSettings.disabled = isCompletedLock;
      }

      const lastLevelId =
        this.config.LEVELS[this.config.LEVELS.length - 1]
          ? this.config.LEVELS[this.config.LEVELS.length - 1].id
          : 5;
      const isFinalChamber = state.currentLevel === lastLevelId;
      const nextLevelId = state.currentLevel + 1;
      const nextLevelCfg = this.config.LEVELS.find((lvl) => lvl.id === nextLevelId);
      const hasUnlockedNext = Boolean(
        nextLevelCfg &&
        Array.isArray(state.unlockedLevels) &&
        state.unlockedLevels.includes(nextLevelId)
      );

      if (this.elements.completeEyebrow) {
        this.elements.completeEyebrow.textContent = isFinalChamber
          ? 'ALL CHAMBERS ALIGNED'
          : 'VIADUCT ALIGNED';
      }
      if (this.elements.completeTitle) {
        this.elements.completeTitle.textContent = isFinalChamber
          ? 'GAME COMPLETED'
          : 'CHAMBER COMPLETE';
      }
      if (this.elements.completeChamberLabel && activeLevel) {
        this.elements.completeChamberLabel.textContent =
          `${activeLevel.code} // ${activeLevel.name}`;
      }
      if (this.elements.completeStatusText) {
        this.elements.completeStatusText.textContent = isFinalChamber
          ? 'FACILITY NETWORK OPERATIONAL // ALL 5 CHAMBERS COMPLETE'
          : 'COMPLETED // OPTICAL LINK STABILIZED';
      }
      if (this.elements.completeUnlockBanner) {
        const tagEl = this.elements.completeUnlockTag;
        if (isFinalChamber) {
          this.elements.completeUnlockBanner.classList.remove('is-hidden');
          this.elements.completeUnlockBanner.classList.add('is-victory');
          if (tagEl) tagEl.textContent = 'FINAL VICTORY';
          if (this.elements.completeUnlockText) {
            this.elements.completeUnlockText.textContent =
              'Vacuum optics viaduct fully calibrated across Sector 04.';
          }
        } else if (state.newlyUnlockedLevel) {
          const unlockedCfg = this.config.LEVELS.find(
            (lvl) => lvl.id === state.newlyUnlockedLevel
          );
          this.elements.completeUnlockBanner.classList.remove('is-hidden', 'is-victory');
          if (tagEl) tagEl.textContent = 'CHAMBER UNLOCKED';
          if (this.elements.completeUnlockText && unlockedCfg) {
            this.elements.completeUnlockText.textContent =
              `${unlockedCfg.code} // ${unlockedCfg.name}`;
          }
        } else {
          this.elements.completeUnlockBanner.classList.add('is-hidden');
          this.elements.completeUnlockBanner.classList.remove('is-victory');
        }
      }
      if (this.elements.completeFinalScore) {
        this.elements.completeFinalScore.textContent =
          String(state.finalScore || 0).padStart(4, '0');
      }
      if (this.elements.completeMoves) {
        this.elements.completeMoves.textContent = String(state.successfulMoves || 0);
      }
      if (this.elements.completeRotations) {
        this.elements.completeRotations.textContent = String(state.successfulRotations || 0);
      }
      if (this.elements.btnNextLevel) {
        if (isFinalChamber) {
          this.elements.btnNextLevel.style.display = 'none';
          this.elements.btnNextLevel.disabled = true;
          this.elements.btnNextLevel.setAttribute('aria-disabled', 'true');
        } else {
          this.elements.btnNextLevel.style.display = '';
          this.elements.btnNextLevel.disabled = !hasUnlockedNext;
          this.elements.btnNextLevel.setAttribute('aria-disabled', String(!hasUnlockedNext));
          this.elements.btnNextLevel.classList.toggle('is-disabled-placeholder', !hasUnlockedNext);
        }
      }

      this.elements.toggleGrid.checked = state.settings.showGrid;
      this.elements.toggleAmbient.checked = state.settings.ambientEffects;
      this.elements.toggleAudio.checked = state.settings.audioEnabled;
      if (this.elements.toggleMute) {
        this.elements.toggleMute.checked = Boolean(state.settings.muted);
      }
      if (this.elements.toggleAmbientAudio) {
        this.elements.toggleAmbientAudio.checked =
          state.settings.ambientAudio !== undefined ? Boolean(state.settings.ambientAudio) : true;
      }

      const syncSlider = (sliderEl, valEl, raw, fallback) => {
        const unit = typeof raw === 'number' && Number.isFinite(raw) ? raw : fallback;
        const pct = Math.max(0, Math.min(100, Math.round(unit * 100)));
        if (sliderEl) sliderEl.value = String(pct);
        if (valEl) valEl.textContent = `${pct}%`;
      };
      syncSlider(this.elements.sliderMasterVolume, this.elements.valMasterVolume, state.settings.masterVolume, 0.75);
      syncSlider(this.elements.sliderMusicVolume, this.elements.valMusicVolume, state.settings.musicVolume, 0.45);
      syncSlider(this.elements.sliderSfxVolume, this.elements.valSfxVolume, state.settings.effectsVolume, 0.8);

      this.syncOnboarding(state);
    }

    syncOnboarding(state) {
      const SCREENS = this.config.SCREENS;
      const el = this.elements;

      if (el.toggleChamberIntros) {
        el.toggleChamberIntros.checked =
          state.settings && state.settings.showChamberIntros !== undefined
            ? Boolean(state.settings.showChamberIntros)
            : true;
      }

      const isWelcomeVisible = Boolean(
        state.isWelcomeOpen &&
        state.currentScreen === SCREENS.MAIN_MENU &&
        !state.isSettingsOpen
      );
      this.toggleOverlay(el.welcomeScreen, isWelcomeVisible);

      const isChamberIntroVisible = Boolean(
        state.isChamberIntroOpen &&
        state.currentScreen === SCREENS.MAIN_MENU &&
        !state.isSettingsOpen &&
        !isWelcomeVisible
      );
      this.toggleOverlay(el.chamberIntroScreen, isChamberIntroVisible);

      if (isChamberIntroVisible && typeof this.handlers.getChamberIntro === 'function') {
        const intro = this.handlers.getChamberIntro(
          state.chamberIntroLevelId || state.currentLevel || 1
        );
        if (intro) {
          if (el.introChamberCode) el.introChamberCode.textContent = String(intro.code || 'CH-01');
          if (el.introDifficultyBadge) {
            el.introDifficultyBadge.textContent = String(intro.difficulty || 'STANDARD').toUpperCase();
          }
          if (el.introChamberTitle) {
            el.introChamberTitle.textContent = `${intro.code || 'CH-01'} — ${String(intro.name || '').toUpperCase()}`;
          }
          if (el.introDifficultyDesc) {
            el.introDifficultyDesc.textContent = String(intro.difficultyDescription || '');
          }
          if (el.introStatGrid) el.introStatGrid.textContent = String(intro.gridLabel || '9×5');
          if (el.introStatOptics) el.introStatOptics.textContent = String(intro.bumperSummary || '1 MOV / 1 FIX');
          if (el.introStatAnodes) el.introStatAnodes.textContent = String(intro.anodeSummary || '1 ANODE');
          if (el.introStatRoute) el.introStatRoute.textContent = String(intro.bounceSummary || '2+ BOUNCES');
          if (el.introObjective) el.introObjective.textContent = String(intro.objective || '');
          if (el.introMechanic) el.introMechanic.textContent = String(intro.hazard || '');
        }
        if (el.toggleIntroSkipFuture) {
          el.toggleIntroSkipFuture.checked = Boolean(
            state.settings && state.settings.showChamberIntros === false
          );
        }
      }

      const steps =
        this.config.TUTORIAL && Array.isArray(this.config.TUTORIAL.STEPS)
          ? this.config.TUTORIAL.STEPS
          : [];
      const currentStep = steps[state.tutorialStepIndex] || null;
      const isCompleteStep = Boolean(
        state.tutorialActive && currentStep && currentStep.type === 'complete'
      );

      const isTutorialCompleteVisible = Boolean(
        state.currentScreen === SCREENS.GAMEPLAY &&
        isCompleteStep &&
        !state.isPaused &&
        !state.isSettingsOpen
      );
      this.toggleOverlay(el.tutorialCompleteScreen, isTutorialCompleteVisible);

      const isTutorialHudVisible = Boolean(
        state.currentScreen === SCREENS.GAMEPLAY &&
        state.tutorialActive &&
        !isCompleteStep &&
        !state.isPaused &&
        !state.isSettingsOpen
      );
      this.toggleOverlay(el.hudTutorialPanel, isTutorialHudVisible);

      if (el.hudTutorialPanel) {
        el.hudTutorialPanel.classList.toggle(
          'is-step-done',
          Boolean(state.tutorialStepCompleted)
        );
      }

      if (isTutorialHudVisible) {
        const total = state.tutorialTotalSteps || steps.length || 7;
        const stepNum = Math.min(total, Math.max(1, (state.tutorialStepIndex || 0) + 1));
        if (el.hudTutorialBadge) {
          el.hudTutorialBadge.textContent = `TRAINING ${stepNum}/${total}`;
        }
        if (el.hudTutorialTitle) {
          el.hudTutorialTitle.textContent = String(state.tutorialStepTitle || '');
        }
        if (el.hudTutorialInstruction) {
          el.hudTutorialInstruction.textContent = String(state.tutorialStepInstruction || '');
        }
        if (el.hudTutorialAction) {
          el.hudTutorialAction.textContent = state.tutorialStepCompleted
            ? 'STEP COMPLETE'
            : String(state.tutorialActionLabel || 'FOLLOW PROMPT');
        }
        if (el.hudTutorialKeys) {
          const keys = Array.isArray(state.tutorialKeys) ? state.tutorialKeys : [];
          const keySig = keys.join('|');
          if (this.lastTutorialKeysSig !== keySig) {
            this.lastTutorialKeysSig = keySig;
            el.hudTutorialKeys.innerHTML = keys
              .map((key) => `<kbd>${String(key).replace(/</g, '&lt;').replace(/>/g, '&gt;')}</kbd>`)
              .join(' ');
          }
        }
        if (el.btnTutorialContinue) {
          const canContinue = Boolean(
            !currentStep ||
            currentStep.type === 'acknowledge' ||
            currentStep.type === 'complete' ||
            state.tutorialStepCompleted
          );
          el.btnTutorialContinue.classList.toggle('is-hidden', !canContinue);
          el.btnTutorialContinue.disabled = !canContinue;
        }
      }

      this.syncAchievementsAndStats(state);
    }

    syncAchievementsAndStats(state) {
      const el = this.elements;
      const SCREENS = this.config.SCREENS;

      // Hint toast during gameplay
      const isHintVisible = Boolean(
        state.currentScreen === SCREENS.GAMEPLAY &&
        state.activeHintText &&
        !state.isPaused &&
        !state.isSettingsOpen &&
        !state.tutorialActive
      );
      this.toggleOverlay(el.hudHintToast, isHintVisible);
      if (el.hudHintText && isHintVisible) {
        el.hudHintText.textContent = String(state.activeHintText);
      }

      // Level complete achievement banner
      if (el.completeAchievementBanner) {
        const unlocked = Array.isArray(state.newlyUnlockedAchievements)
          ? state.newlyUnlockedAchievements
          : [];
        if (unlocked.length > 0 && state.currentScreen === SCREENS.LEVEL_COMPLETE) {
          el.completeAchievementBanner.classList.remove('is-hidden');
          if (el.completeAchievementText) {
            el.completeAchievementText.textContent = unlocked.map((a) => a.title).join(' · ');
          }
        } else {
          el.completeAchievementBanner.classList.add('is-hidden');
        }
      }

      // Achievements & Statistics modal
      const isModalOpen = Boolean(state.isAchievementsOpen && !state.isSettingsOpen);
      this.toggleOverlay(el.achievementsModal, isModalOpen);
      if (!isModalOpen) return;

      const stats = state.playerStats || {};
      const achievements = Array.isArray(state.achievements) ? state.achievements : [];
      const unlockedCount =
        typeof stats.unlockedAchievementsCount === 'number'
          ? stats.unlockedAchievementsCount
          : achievements.filter((a) => a.unlocked).length;
      const totalAch =
        typeof stats.totalAchievementsCount === 'number'
          ? stats.totalAchievementsCount
          : achievements.length || 10;

      if (el.achSummaryBadge) {
        el.achSummaryBadge.textContent = `${unlockedCount} / ${totalAch} UNLOCKED`;
      }
      if (el.achProgressFill) {
        const pct = totalAch > 0 ? Math.round((unlockedCount / totalAch) * 100) : 0;
        el.achProgressFill.style.width = `${pct}%`;
      }

      if (el.statCompleted) {
        el.statCompleted.textContent =
          `${stats.completedChambers || 0} / ${stats.totalChambers || this.config.LEVELS.length}`;
      }
      if (el.statAttempts) {
        el.statAttempts.textContent = String(stats.totalAttempts || 0);
      }
      if (el.statFailures) {
        el.statFailures.textContent = String(stats.totalFailures || 0);
      }
      if (el.statHints) {
        el.statHints.textContent = String(stats.hintsUsed || 0);
      }
      if (el.statCleanSolves) {
        el.statCleanSolves.textContent = String(stats.cleanSolves || 0);
      }
      if (el.statTotalScore) {
        el.statTotalScore.textContent = String(stats.totalBestScore || 0).padStart(4, '0');
      }

      const bestScores = stats.bestScores || state.bestScores || {};
      const scoreSig = this.config.LEVELS.map(
        (l) => `${l.id}:${bestScores[String(l.id)] || 0}`
      ).join(',');
      const achSig = achievements.map((a) => `${a.id}:${a.unlocked ? 1 : 0}`).join(',');
      const signature = `${scoreSig}|${achSig}`;
      if (signature === this.lastRenderedAchievementsSignature) {
        return;
      }
      this.lastRenderedAchievementsSignature = signature;

      if (el.statsBestScoresRow) {
        el.statsBestScoresRow.innerHTML = this.config.LEVELS.map((lvl) => {
          const val = bestScores[String(lvl.id)] || 0;
          const hasScore = val > 0;
          return `
            <div class="stats-score-chip ${hasScore ? 'has-score' : ''}" role="listitem">
              <span class="stats-score-chip__code">${lvl.code}</span>
              <span class="stats-score-chip__val">${hasScore ? String(val).padStart(4, '0') : '----'}</span>
            </div>
          `;
        }).join('');
      }

      if (el.achievementsGrid) {
        el.achievementsGrid.innerHTML = achievements
          .map((ach) => {
            const unlockedClass = ach.unlocked ? 'is-unlocked' : 'is-locked';
            const badgeText = ach.unlocked ? 'UNLOCKED' : 'LOCKED';
            return `
              <div class="achievement-card ${unlockedClass}" role="listitem">
                <div class="achievement-card__top">
                  <span class="achievement-card__cat">${ach.category || 'GENERAL'}</span>
                  <span class="achievement-card__status">${badgeText}</span>
                </div>
                <div class="achievement-card__title">${ach.title}</div>
                <div class="achievement-card__desc">${ach.description}</div>
              </div>
            `;
          })
          .join('');
      }
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { UIController };
  }

  if (global) {
    global.LaserViaduct = global.LaserViaduct || {};
    global.LaserViaduct.UIController = UIController;
  }
})(typeof window !== 'undefined' ? window : globalThis);
