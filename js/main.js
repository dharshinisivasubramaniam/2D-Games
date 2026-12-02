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
    const inputManager = new InputManager(canvas, CONFIG);
    const gameplayScene = new GameplayScene(CONFIG);
    const engine = new GameEngine(
      canvas,
      CONFIG,
      inputManager,
      gameplayScene,
      progressManager
    );

    const ui = new UIController(CONFIG, {
      onPlay: () => engine.startGame(),
      onSelectLevel: (levelId) => engine.selectLevel(levelId),
      onTogglePause: () => engine.togglePause(),
      onReturnToMenu: () => engine.returnToMenu(),
      onNextLevel: () => {
        if (!engine.goToNextLevel()) {
          engine.returnToMenu();
        }
      },
      onRetryLevel: () => engine.retryLevel(),
      onSettingsVisibilityChange: (isOpen) => engine.setSettingsOpen(isOpen),
      onSettingChange: (key, value) => engine.updateSetting(key, value),
      onResetConfirmChange: (isOpen) => engine.setResetConfirmOpen(isOpen),
      onConfirmResetProgress: () => engine.resetSavedProgress(),
    });

    engine.init((nextState) => {
      ui.sync(nextState);
    });

    namespace.progress = progressManager;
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
