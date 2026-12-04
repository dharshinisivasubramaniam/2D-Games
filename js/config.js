/**
 * Laser Viaduct — Configuration & Level Definitions
 * Phase 14: Interactive tutorial, chamber introductions, and player onboarding.
 */
(function (global) {
  'use strict';

  const CONFIG = Object.freeze({
    TITLE: 'LASER VIADUCT',
    VERSION: '0.14.0',
    PHASE_LABEL: 'PHASE 14 — INTERACTIVE TUTORIAL & PLAYER ONBOARDING SYSTEM',

    CANVAS: Object.freeze({
      LOGICAL_WIDTH: 1280,
      LOGICAL_HEIGHT: 720,
      GRID_SIZE: 64,
      PARTICLE_COUNT: 32,
      MAX_DPR: 2,
    }),

    BOARD: Object.freeze({
      PADDING_TOP: 86,
      PADDING_BOTTOM: 58,
      PADDING_X: 96,
      MAX_CELL_SIZE: 76,
    }),

    LASER: Object.freeze({
      MAX_BOUNCES: 16,
      MAX_DISTANCE: 4000,
      MAX_SEGMENTS: 17,
      RAY_EPSILON: 0.05,
      CORE_WIDTH: 2.5,
      GLOW_WIDTH: 9,
      DEFAULT_COLOR: '#22d3ee',
    }),

    EFFECTS: Object.freeze({
      ENABLED: true,
      MAX_PARTICLES: 96,
      MAX_EFFECTS: 48,
      PULSE_SPEED: 220,
      PULSE_SPACING: 140,
      PULSE_SIZE: 12,
      GLOW_STRENGTH: 1.0,
      REFLECTION_IMPACT_DURATION: 0.34,
      SPARK_LIFETIME: 0.28,
      EMITTER_ANIM_SPEED: 3.0,
      EMITTER_FLASH_DURATION: 0.28,
      RECEIVER_ACTIVATION_DURATION: 0.45,
      ANODE_VISUAL_INTENSITY: 1.0,
    }),

    RECEIVER: Object.freeze({
      HOUSING_RADIUS_RATIO: 0.34,
      APERTURE_RADIUS_RATIO: 0.22,
      DEFAULT_ANGULAR_TOLERANCE_DEG: 15,
      ACTIVATION_SPEED: 4.5,
      DEACTIVATION_SPEED: 6.0,
    }),

    COMPLETION: Object.freeze({
      CONFIRMATION_DELAY: 0.35,
      SEQUENCE_DURATION: 0.9,
      SCREEN_GLOW_ALPHA: 0.22,
    }),

    SCORING: Object.freeze({
      INITIAL_SCORE: 0,
      MOVE_POINTS: 50,
      ROTATION_POINTS: 25,
      COMPLETION_BONUS: 500,
    }),

    STORAGE: Object.freeze({
      PROGRESS_KEY: 'laser_viaduct_progress_v1',
      SETTINGS_KEY: 'laser_viaduct_settings_v1',
      SAVE_VERSION: 1,
    }),

    AUDIO: Object.freeze({
      ENABLED: true,
      DEFAULT_MASTER_VOLUME: 0.75,
      DEFAULT_MUSIC_VOLUME: 0.45,
      DEFAULT_EFFECTS_VOLUME: 0.8,
      DEFAULT_AMBIENT_VOLUME: 0.35,
      DEFAULT_MUTED: false,
      DEFAULT_AMBIENT_ENABLED: true,
      SFX_COOLDOWN_MS: 65,
      AMBIENT_FADE_DURATION: 0.45,
      TRANSITION_DURATION: 0.18,
      MAX_CONCURRENT_SFX: 10,
    }),

    TUTORIAL: Object.freeze({
      ENABLED: true,
      TOTAL_STEPS: 7,
      STEPS: Object.freeze([
        Object.freeze({
          id: 1,
          code: '01',
          key: 'MEET_LAB',
          title: 'MEET THE LABORATORY',
          instruction: 'Observe the cyan emitter, angled bumpers, and target receiver aperture across the chasm.',
          actionLabel: 'Click Continue to begin calibration',
          type: 'acknowledge',
          focusTarget: 'overview',
          keys: ['CONTINUE'],
        }),
        Object.freeze({
          id: 2,
          code: '02',
          key: 'CONTROL_EMITTER',
          title: 'CONTROL THE EMITTER',
          instruction: 'Click the emitter and rotate its beam using Q, E, or Arrow keys.',
          actionLabel: 'Rotate the emitter at least once',
          type: 'action',
          requiredEvent: 'emitter_rotate',
          focusTarget: 'emitter',
          keys: ['CLICK', 'Q', 'E', 'ARROWS'],
        }),
        Object.freeze({
          id: 3,
          code: '03',
          key: 'MOVE_BUMPER',
          title: 'POSITION THE BUMPER',
          instruction: 'Drag the movable bumper onto another valid platform tile. Chasm cells are blocked.',
          actionLabel: 'Move the movable bumper to a valid cell',
          type: 'action',
          requiredEvent: 'bumper_move',
          focusTarget: 'movable_bumper',
          keys: ['DRAG'],
        }),
        Object.freeze({
          id: 4,
          code: '04',
          key: 'ROTATE_BUMPER',
          title: 'ROTATE A BUMPER',
          instruction: 'Select the movable bumper and press R to rotate CW or Shift + R for CCW.',
          actionLabel: 'Rotate the movable bumper once',
          type: 'action',
          requiredEvent: 'bumper_rotate',
          focusTarget: 'movable_bumper',
          keys: ['R', 'SHIFT+R'],
        }),
        Object.freeze({
          id: 5,
          code: '05',
          key: 'CONNECT_RECEIVER',
          title: 'CONNECT THE RECEIVER',
          instruction: 'Aim the emitter upward and align the bumper so the beam enters the top of the receiver.',
          actionLabel: 'Connect the laser beam to the receiver',
          type: 'action',
          requiredEvent: 'receiver_connected',
          focusTarget: 'receiver',
          keys: ['DRAG', 'R'],
        }),
        Object.freeze({
          id: 6,
          code: '06',
          key: 'THERMAL_HAZARDS',
          title: 'THERMAL CONTAINMENT',
          instruction: 'Glass anodes absorb heat from direct beams. Keep Warning and Critical zones below 100°C.',
          actionLabel: 'Acknowledge thermal hazard briefing',
          type: 'acknowledge',
          focusTarget: 'anode',
          keys: ['CONTINUE'],
        }),
        Object.freeze({
          id: 7,
          code: '07',
          key: 'COMPLETE_TRAINING',
          title: 'TRAINING COMPLETE',
          instruction: 'Optics calibration certified across emitter routing, bumper mechanics, and thermal safety.',
          actionLabel: 'Continue to Chamber 01 or replay training',
          type: 'complete',
          focusTarget: 'overview',
          keys: [],
        }),
      ]),
    }),

    CHAMBER_INTROS: Object.freeze({
      1: Object.freeze({
        objective: 'Redirect the coherent beam across the central chasm into the upper receiver aperture.',
        hazard: '1 Glass Anode thermal monitor above the primary reflector column.',
      }),
      2: Object.freeze({
        objective: 'Bridge two vacuum chasms by positioning your relay bumper along the upper viaduct lane.',
        hazard: 'Dual fixed mirrors with two flanking Glass Anodes near relay paths.',
      }),
      3: Object.freeze({
        objective: 'Synchronize two movable reflectors around an angled vault and locked corner mounts.',
        hazard: 'Higher thermal buildup along the central platform column.',
      }),
      4: Object.freeze({
        objective: 'Thread a split multi-chasm viaduct using precision reflection alignment.',
        hazard: 'Three sensitive Glass Anodes guard the lower bypass corridor.',
      }),
      5: Object.freeze({
        objective: 'Complete the master optical array across four chasms to energize the Final Aperture.',
        hazard: 'Three high-rate Glass Anodes and five total reflectors demand exact routing.',
      }),
    }),

    THERMAL: Object.freeze({
      MAX_TEMPERATURE: 100,
      AMBIENT_TEMPERATURE: 22,
      HEATING_RATE: 28,
      COOLING_RATE: 14,
      WARNING_THRESHOLD: 60,
      CRITICAL_THRESHOLD: 85,
      OVERHEAT_THRESHOLD: 100,
      TEMPERATURE_DECAY_RATE: 0.35,
      ANODE_RADIUS_RATIO: 0.28,
    }),

    INTERACTION: Object.freeze({
      ROTATION_STEP_DEG: 45,
      ROTATION_ANIM_SPEED: 540,
      BUMPER_ROTATION_STEP_DEG: 45,
      BUMPER_ROTATION_ANIM_SPEED: 540,
      BUMPER_HIT_PADDING: 8,
      BUMPER_FEEDBACK_DURATION: 1.8,
      REFLECTION_PREVIEW_LENGTH_CELLS: 3.0,
      EMITTER_ROTATION_STEP_DEG: 45,
      EMITTER_ROTATION_ANIM_SPEED: 540,
      EMITTER_HIT_PADDING: 8,
    }),

    LOOP: Object.freeze({
      MAX_DELTA_TIME: 0.05,
    }),

    PALETTE: Object.freeze({
      navyDeep: '#060a14',
      navyMid: '#0b1324',
      charcoalPanel: '#101726',
      platformBase: '#131d31',
      platformHighlight: 'rgba(148, 163, 184, 0.12)',
      platformBorder: 'rgba(34, 211, 238, 0.18)',
      gridLine: 'rgba(34, 211, 238, 0.055)',
      gridSubLine: 'rgba(56, 189, 248, 0.025)',
      cyanElectric: '#22d3ee',
      neonBlue: '#38bdf8',
      tungstenWarm: '#f59e0b',
      purpleSubtle: '#8b5cf6',
      chasmEdge: 'rgba(56, 189, 248, 0.24)',
      chasmFloor: '#04070f',
      chasmCell: '#050912',
      textMuted: 'rgba(148, 163, 184, 0.45)',
    }),

    SCREENS: Object.freeze({
      MAIN_MENU: 'MAIN_MENU',
      LEVEL_SELECT: 'LEVEL_SELECT',
      GAMEPLAY: 'GAMEPLAY',
      PAUSED: 'PAUSED',
      LEVEL_COMPLETE: 'LEVEL_COMPLETE',
      GAME_OVER: 'GAME_OVER',
    }),

    LEVELS: Object.freeze([
      Object.freeze({
        id: 1,
        code: 'CH-01',
        name: 'Tube Array I',
        subtitle: 'Calibration Span',
        difficulty: 'Calibration',
        board: Object.freeze({ rows: 5, cols: 9 }),
        emitter: Object.freeze({ col: 1, row: 3, direction: 'UP' }),
        receiver: Object.freeze({
          col: 7,
          row: 3,
          orientation: 'UP',
          acceptedDirection: 'DOWN',
          angularTolerance: 15,
        }),
        chasmRegions: Object.freeze([
          Object.freeze({ col: 3, row: 0, width: 3, height: 5 }),
        ]),
        bumpers: Object.freeze([
          Object.freeze({ col: 1, row: 1, rotation: 45, type: 'movable' }),
          Object.freeze({ col: 7, row: 1, rotation: 45, type: 'fixed' }),
        ]),
        anodes: Object.freeze([
          Object.freeze({ col: 1, row: 0, heatingRate: 22, coolingRate: 16 }),
        ]),
      }),
      Object.freeze({
        id: 2,
        code: 'CH-02',
        name: 'Vacuum Relay',
        subtitle: 'Dual Chasm',
        difficulty: 'Standard',
        board: Object.freeze({ rows: 6, cols: 10 }),
        emitter: Object.freeze({ col: 0, row: 4, direction: 'RIGHT' }),
        receiver: Object.freeze({
          col: 9,
          row: 4,
          orientation: 'UP',
          acceptedDirection: 'DOWN',
          angularTolerance: 15,
        }),
        chasmRegions: Object.freeze([
          Object.freeze({ col: 2, row: 0, width: 2, height: 6 }),
          Object.freeze({ col: 6, row: 0, width: 2, height: 6 }),
        ]),
        bumpers: Object.freeze([
          Object.freeze({ col: 4, row: 4, rotation: 135, type: 'fixed' }),
          Object.freeze({ col: 5, row: 1, rotation: 45, type: 'movable' }),
          Object.freeze({ col: 9, row: 1, rotation: 45, type: 'fixed' }),
        ]),
        anodes: Object.freeze([
          Object.freeze({ col: 1, row: 1, heatingRate: 26, coolingRate: 15 }),
          Object.freeze({ col: 5, row: 2, heatingRate: 26, coolingRate: 15 }),
        ]),
      }),
      Object.freeze({
        id: 3,
        code: 'CH-03',
        name: 'Filament Drift',
        subtitle: 'Angled Vault',
        difficulty: 'Intermediate',
        board: Object.freeze({ rows: 7, cols: 11 }),
        emitter: Object.freeze({ col: 1, row: 5, direction: 'UP' }),
        receiver: Object.freeze({
          col: 9,
          row: 6,
          orientation: 'UP',
          acceptedDirection: 'DOWN',
          angularTolerance: 15,
        }),
        chasmRegions: Object.freeze([
          Object.freeze({ col: 2, row: 1, width: 3, height: 5 }),
          Object.freeze({ col: 6, row: 1, width: 3, height: 5 }),
        ]),
        bumpers: Object.freeze([
          Object.freeze({ col: 1, row: 0, rotation: 45, type: 'movable' }),
          Object.freeze({ col: 5, row: 0, rotation: 45, type: 'fixed' }),
          Object.freeze({ col: 5, row: 4, rotation: 135, type: 'movable' }),
          Object.freeze({ col: 9, row: 3, rotation: 45, type: 'fixed' }),
        ]),
        anodes: Object.freeze([
          Object.freeze({ col: 5, row: 5, heatingRate: 30, coolingRate: 13 }),
          Object.freeze({ col: 0, row: 2, heatingRate: 30, coolingRate: 13 }),
        ]),
      }),
      Object.freeze({
        id: 4,
        code: 'CH-04',
        name: 'Cryo Conduit',
        subtitle: 'Split Viaduct',
        difficulty: 'Advanced',
        board: Object.freeze({ rows: 7, cols: 12 }),
        emitter: Object.freeze({ col: 1, row: 2, direction: 'RIGHT' }),
        receiver: Object.freeze({
          col: 10,
          row: 5,
          orientation: 'UP',
          acceptedDirection: 'DOWN',
          angularTolerance: 15,
        }),
        chasmRegions: Object.freeze([
          Object.freeze({ col: 3, row: 0, width: 2, height: 5 }),
          Object.freeze({ col: 5, row: 2, width: 2, height: 2 }),
          Object.freeze({ col: 7, row: 0, width: 2, height: 5 }),
        ]),
        bumpers: Object.freeze([
          Object.freeze({ col: 2, row: 2, rotation: 45, type: 'fixed' }),
          Object.freeze({ col: 2, row: 5, rotation: 135, type: 'movable' }),
          Object.freeze({ col: 5, row: 5, rotation: 45, type: 'movable' }),
          Object.freeze({ col: 6, row: 1, rotation: 135, type: 'fixed' }),
          Object.freeze({ col: 10, row: 1, rotation: 45, type: 'fixed' }),
        ]),
        anodes: Object.freeze([
          Object.freeze({ col: 2, row: 6, heatingRate: 34, coolingRate: 12 }),
          Object.freeze({ col: 5, row: 6, heatingRate: 34, coolingRate: 12 }),
          Object.freeze({ col: 8, row: 5, heatingRate: 34, coolingRate: 12 }),
        ]),
      }),
      Object.freeze({
        id: 5,
        code: 'CH-05',
        name: 'Core Singularity',
        subtitle: 'Final Aperture',
        difficulty: 'Master',
        board: Object.freeze({ rows: 8, cols: 12 }),
        emitter: Object.freeze({ col: 0, row: 3, direction: 'RIGHT' }),
        receiver: Object.freeze({
          col: 10,
          row: 7,
          orientation: 'UP',
          acceptedDirection: 'DOWN',
          angularTolerance: 15,
        }),
        chasmRegions: Object.freeze([
          Object.freeze({ col: 2, row: 1, width: 2, height: 6 }),
          Object.freeze({ col: 5, row: 0, width: 2, height: 3 }),
          Object.freeze({ col: 5, row: 5, width: 2, height: 3 }),
          Object.freeze({ col: 8, row: 1, width: 2, height: 6 }),
        ]),
        bumpers: Object.freeze([
          Object.freeze({ col: 4, row: 3, rotation: 135, type: 'fixed' }),
          Object.freeze({ col: 4, row: 0, rotation: 45, type: 'movable' }),
          Object.freeze({ col: 7, row: 0, rotation: 45, type: 'fixed' }),
          Object.freeze({ col: 7, row: 3, rotation: 135, type: 'movable' }),
          Object.freeze({ col: 10, row: 4, rotation: 45, type: 'fixed' }),
        ]),
        anodes: Object.freeze([
          Object.freeze({ col: 7, row: 5, heatingRate: 38, coolingRate: 11 }),
          Object.freeze({ col: 4, row: 5, heatingRate: 38, coolingRate: 11 }),
          Object.freeze({ col: 1, row: 6, heatingRate: 38, coolingRate: 11 }),
        ]),
      }),
    ]),

    createInitialState() {
      const initialScore =
        (CONFIG.SCORING && typeof CONFIG.SCORING.INITIAL_SCORE === 'number')
          ? CONFIG.SCORING.INITIAL_SCORE
          : 0;
      const ambientTemp =
        (CONFIG.THERMAL && typeof CONFIG.THERMAL.AMBIENT_TEMPERATURE === 'number')
          ? CONFIG.THERMAL.AMBIENT_TEMPERATURE
          : 22;
      const maxTemp =
        (CONFIG.THERMAL && typeof CONFIG.THERMAL.MAX_TEMPERATURE === 'number')
          ? CONFIG.THERMAL.MAX_TEMPERATURE
          : 100;
      return {
        currentScreen: 'MAIN_MENU',
        currentLevel: 1,
        unlockedLevels: [1],
        completedLevels: [],
        bestScores: {},
        totalCompleted: 0,
        gameCompleted: false,
        lastPlayedLevel: 1,
        newlyUnlockedLevel: null,
        isNewBestScore: false,
        gameStarted: false,
        isPaused: false,
        isSettingsOpen: false,
        isResetConfirmOpen: false,
        targetConnected: false,
        levelCompleted: false,
        completionTriggered: false,
        completionTime: 0,
        finalScore: 0,
        successfulMoves: 0,
        successfulRotations: 0,
        anodeTemperature: ambientTemp,
        maxAnodeTemperature: maxTemp,
        thermalStatus: 'NORMAL',
        thermalProgress: 0,
        isThermalFailed: false,
        thermalFailureReason: '',
        emitterSelected: false,
        emitterDirection: 'RIGHT',
        emitterAngleDeg: 0,
        bumperSelected: false,
        bumperId: '',
        bumperAngleDeg: 0,
        bumperLocked: false,
        bumperPlacementStatus: 'READY',
        bumperFeedbackMessage: '',
        bumperHasReflection: false,
        bumperReflectionAngleDeg: null,
        isWelcomeOpen: false,
        isChamberIntroOpen: false,
        chamberIntroLevelId: 1,
        tutorialActive: false,
        tutorialCompleted: false,
        tutorialSkipped: false,
        tutorialPaused: false,
        tutorialStepIndex: 0,
        tutorialTotalSteps: 7,
        tutorialStepTitle: '',
        tutorialStepInstruction: '',
        tutorialActionLabel: '',
        tutorialFocusTarget: 'none',
        tutorialStepCompleted: false,
        tutorialKeys: [],
        score: initialScore,
        settings: {
          showGrid: true,
          ambientEffects: true,
          audioEnabled: true,
          masterVolume: 0.75,
          musicVolume: 0.45,
          effectsVolume: 0.8,
          ambientAudio: true,
          muted: false,
          tutorialCompleted: false,
          tutorialSkipped: false,
          showOnboarding: true,
          showChamberIntros: true,
        },
      };
    },
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = CONFIG;
  }

  if (global) {
    global.LaserViaduct = global.LaserViaduct || {};
    global.LaserViaduct.CONFIG = CONFIG;
  }
})(typeof window !== 'undefined' ? window : globalThis);
