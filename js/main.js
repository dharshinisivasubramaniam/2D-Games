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
    const audioManager = AudioManager ? new AudioManager(CONFIG) : null;
    const inputManager = new InputManager(canvas, CONFIG);
    const gameplayScene = new GameplayScene(CONFIG);
    const engine = new GameEngine(
      canvas,
      CONFIG,
      inputManager,
      gameplayScene,
      progressManager,
      settingsManager,
      audioManager
    );

    const ui = new UIController(CONFIG, {
      onPlay: () => {
        engine.playUiSound('ui_click');
        engine.startGame();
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
      onUiSound: (type) => engine.playUiSound(type),
    });

    engine.init((nextState) => {
      ui.sync(nextState);
    });

    namespace.progress = progressManager;
    namespace.settings = settingsManager;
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
