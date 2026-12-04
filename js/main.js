/**
 * Laser Viaduct — Application Entry Point
 * Phase 8: Bootstraps ProgressManager, InputManager, GameplayScene, GameEngine, and UIController.
 */
(function (global) {
  'use strict';

  function bootstrap() {
    const namespace = global.LaserViaduct || {};
    const {
      CONFIG,
      ProgressManager,
      SettingsManager,
      AchievementManager,
      TutorialManager,
      AudioManager,
      InputManager,
      GameplayScene,
      GameEngine,
      UIController,
    } = namespace;

    const canvas = document.getElementById('game-canvas');
    if (
      !canvas ||
      !CONFIG ||
      !InputManager ||
      !GameplayScene ||
      !GameEngine ||
      !UIController
    ) {
      console.error(
        'Laser Viaduct failed to initialize: missing required modules or canvas element.'
      );
      return;
    }

    const progressManager = ProgressManager ? new ProgressManager(CONFIG) : null;
    const settingsManager = SettingsManager ? new SettingsManager(CONFIG) : null;
    const achievementManager = AchievementManager
      ? new AchievementManager(CONFIG, progressManager, null, settingsManager)
      : null;
    const audioManager = AudioManager ? new AudioManager(CONFIG) : null;
    const tutorialManager = TutorialManager
      ? new TutorialManager(CONFIG, settingsManager)
      : null;
    const inputManager = new InputManager(canvas, CONFIG);
    const gameplayScene = new GameplayScene(CONFIG);
    const engine = new GameEngine(
      canvas,
      CONFIG,
      inputManager,
      gameplayScene,
      progressManager,
      settingsManager,
      audioManager,
      tutorialManager,
      achievementManager
    );

    const ui = new UIController(CONFIG, {
      onPlay: () => {
        engine.playUiSound('ui_click');
        engine.openChamberIntro();
      },
      onSelectLevel: (levelId) => {
        engine.playUiSound('menu_nav');
        engine.selectLevel(levelId);
      },
      onTogglePause: () => {
        engine.playUiSound('ui_click');
        engine.togglePause();
      },
      onReturnToMenu: () => {
        engine.playUiSound('menu_nav');
        engine.returnToMenu();
      },
      onNextLevel: () => {
        engine.playUiSound('ui_click');
        if (!engine.goToNextLevel()) {
          engine.returnToMenu();
        }
      },
      onRetryLevel: () => {
        engine.playUiSound('ui_click');
        engine.retryLevel();
      },
      onSettingsVisibilityChange: (isOpen) => {
        engine.playUiSound('ui_click');
        engine.setSettingsOpen(isOpen);
      },
      onSettingChange: (key, value) => engine.updateSetting(key, value),
      onResetConfirmChange: (isOpen) => {
        engine.playUiSound('ui_click');
        engine.setResetConfirmOpen(isOpen);
      },
      onConfirmResetProgress: () => {
        engine.playUiSound('menu_nav');
        engine.resetSavedProgress();
      },
      onStartTutorial: () => {
        engine.playUiSound('ui_click');
        engine.startTutorial();
      },
      onSkipTutorial: () => {
        engine.playUiSound('menu_nav');
        engine.skipTutorial();
      },
      onContinueTutorialStep: () => {
        engine.playUiSound('ui_click');
        engine.continueTutorialStep();
      },
      onSkipTutorialStep: () => {
        engine.playUiSound('menu_nav');
        engine.skipTutorialStep();
      },
      onExitTutorial: () => {
        engine.playUiSound('menu_nav');
        engine.exitTutorial();
      },
      onReplayTutorial: () => {
        engine.playUiSound('ui_click');
        engine.restartTutorial();
      },
      onFinishTutorialToChamber: () => {
        engine.playUiSound('ui_click');
        engine.finishTutorialToChamber(1);
      },
      onStartChamberFromIntro: (skipFuture) => {
        engine.playUiSound('ui_click');
        engine.startChamberFromIntro(skipFuture);
      },
      onCloseChamberIntro: () => {
        engine.playUiSound('menu_nav');
        engine.closeChamberIntro();
      },
      getChamberIntro: (levelId) => engine.getChamberIntroData(levelId),
      onAchievementsVisibilityChange: (isOpen) => {
        engine.playUiSound('ui_click');
        engine.setAchievementsOpen(isOpen);
      },
      onRequestHint: () => {
        engine.playUiSound('ui_click');
        engine.requestGameplayHint();
      },
      onDismissHint: () => engine.dismissGameplayHint(),
      onUiSound: (type) => engine.playUiSound(type),
    });

    engine.init((nextState) => {
      ui.sync(nextState);
    });

    namespace.progress = progressManager;
    namespace.settings = settingsManager;
    namespace.achievements = achievementManager;
    namespace.tutorial = tutorialManager;
    namespace.audio = audioManager;
    namespace.input = inputManager;
    namespace.scene = gameplayScene;
    namespace.engine = engine;
    namespace.ui = ui;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})(window);
