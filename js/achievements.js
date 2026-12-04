/**
 * Laser Viaduct — Achievements & Player Statistics Manager
 * Phase 16: Tracks player attempts, completions, failures, hints, scores,
 * evaluates milestone conditions, and persists state via localStorage.
 */
(function (global) {
  'use strict';

  function nonNegInt(val, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n) || n < 0) return fallback || 0;
    return Math.floor(n);
  }

  class AchievementManager {
    constructor(config, progressManager, storage, settingsManager) {
      this.config = config || {};
      this.progressManager = progressManager || null;
      this.settingsManager = settingsManager || null;

      const ns = global.LaserViaduct || {};
      if (ns.AchievementsStorage) {
        this.store = new ns.AchievementsStorage(this.config, storage);
      } else {
        let storageMod = null;
        if (typeof require === 'function') {
          try {
            storageMod = require('./storage.js');
          } catch (_) {
            storageMod = null;
          }
        }
        if (storageMod && storageMod.AchievementsStorage) {
          this.store = new storageMod.AchievementsStorage(this.config, storage);
        } else {
          const fallbackStorage = storage || null;
          const key =
            (this.config.STORAGE && this.config.STORAGE.ACHIEVEMENTS_KEY) ||
            'laser_viaduct_achievements_v1';
          this.store = {
            loadRaw() {
              if (!fallbackStorage) return null;
              try {
                const raw = fallbackStorage.getItem(key);
                return raw ? JSON.parse(raw) : null;
              } catch (_) {
                return null;
              }
            },
            saveRaw(payload) {
              if (!fallbackStorage) return false;
              try {
                fallbackStorage.setItem(key, JSON.stringify({ version: 1, ...payload }));
                return true;
              } catch (_) {
                return false;
              }
            },
            clearRaw() {
              if (fallbackStorage && typeof fallbackStorage.removeItem === 'function') {
                fallbackStorage.removeItem(key);
              }
            },
          };
        }
      }

      this.definitions = Array.isArray(this.config.ACHIEVEMENTS)
        ? this.config.ACHIEVEMENTS
        : [];
      this.validDefIds = new Set(this.definitions.map((a) => a.id));

      this.attemptThermalFailed = false;
      this.stats = this.createDefaultStats();
      this.unlocked = {};

      this.load();
      this.syncFromProgress(null, null, false);
    }

    createDefaultStats() {
      const levels = Array.isArray(this.config.LEVELS) ? this.config.LEVELS : [];
      return {
        totalAttempts: 0,
        totalFailures: 0,
        hintsUsed: 0,
        cleanSolves: 0,
        parSolves: 0,
        totalMoves: 0,
        totalRotations: 0,
        completedChambers: 0,
        totalChambers: levels.length || 5,
        completedLevels: [],
        bestScores: {},
        highestScore: 0,
        totalBestScore: 0,
        gameCompleted: false,
        tutorialCompleted: false,
      };
    }

    sanitizeLoadedState(raw) {
      const defaults = this.createDefaultStats();
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return { stats: defaults, unlocked: {} };
      }

      const rawStats = raw.stats && typeof raw.stats === 'object' ? raw.stats : {};
      const stats = {
        ...defaults,
        totalAttempts: nonNegInt(rawStats.totalAttempts, 0),
        totalFailures: nonNegInt(rawStats.totalFailures, 0),
        hintsUsed: nonNegInt(rawStats.hintsUsed, 0),
        cleanSolves: nonNegInt(rawStats.cleanSolves, 0),
        parSolves: nonNegInt(rawStats.parSolves, 0),
        totalMoves: nonNegInt(rawStats.totalMoves, 0),
        totalRotations: nonNegInt(rawStats.totalRotations, 0),
        tutorialCompleted: Boolean(rawStats.tutorialCompleted),
      };

      const unlocked = {};
      if (raw.unlocked && typeof raw.unlocked === 'object' && !Array.isArray(raw.unlocked)) {
        const keys = Object.keys(raw.unlocked);
        for (let i = 0; i < keys.length; i++) {
          const id = keys[i];
          if (!this.validDefIds.has(id)) continue;
          const entry = raw.unlocked[id];
          if (entry && typeof entry === 'object') {
            unlocked[id] = {
              unlockedAt: nonNegInt(entry.unlockedAt, Date.now()),
            };
          } else if (entry === true) {
            unlocked[id] = { unlockedAt: Date.now() };
          }
        }
      }

      return { stats, unlocked };
    }

    load() {
      const parsed = this.store.loadRaw();
      const sanitized = this.sanitizeLoadedState(parsed);
      this.stats = sanitized.stats;
      this.unlocked = sanitized.unlocked;
      return this.getState();
    }

    save() {
      return this.store.saveRaw({
        stats: {
          totalAttempts: this.stats.totalAttempts,
          totalFailures: this.stats.totalFailures,
          hintsUsed: this.stats.hintsUsed,
          cleanSolves: this.stats.cleanSolves,
          parSolves: this.stats.parSolves,
          totalMoves: this.stats.totalMoves,
          totalRotations: this.stats.totalRotations,
          tutorialCompleted: this.stats.tutorialCompleted,
        },
        unlocked: { ...this.unlocked },
      });
    }

    syncFromProgress(progressOverride, settingsOverride, shouldSave) {
      const progress =
        progressOverride ||
        (this.progressManager && typeof this.progressManager.getProgress === 'function'
          ? this.progressManager.getProgress()
          : null);
      const settings =
        settingsOverride ||
        (this.settingsManager && typeof this.settingsManager.getSettings === 'function'
          ? this.settingsManager.getSettings()
          : null);

      const levels = Array.isArray(this.config.LEVELS) ? this.config.LEVELS : [];
      this.stats.totalChambers = levels.length || 5;

      if (progress) {
        const completed = Array.isArray(progress.completedLevels)
          ? [...progress.completedLevels]
          : [];
        const bestScores =
          progress.bestScores && typeof progress.bestScores === 'object'
            ? { ...progress.bestScores }
            : {};

        let highest = 0;
        let totalBest = 0;
        const vals = Object.values(bestScores);
        for (let i = 0; i < vals.length; i++) {
          const s = nonNegInt(vals[i], 0);
          totalBest += s;
          if (s > highest) highest = s;
        }

        this.stats.completedLevels = completed;
        this.stats.completedChambers = completed.length;
        this.stats.bestScores = bestScores;
        this.stats.highestScore = highest;
        this.stats.totalBestScore = totalBest;
        this.stats.gameCompleted = Boolean(progress.gameCompleted);
      }

      if (settings && settings.tutorialCompleted) {
        this.stats.tutorialCompleted = true;
      }

      const newlyUnlocked = this.evaluateAchievements();
      if (shouldSave !== false && (newlyUnlocked.length > 0 || this.store.lastSerialized !== null)) {
        this.save();
      }
      return newlyUnlocked;
    }

    checkCondition(id) {
      const s = this.stats;
      switch (id) {
        case 'FIRST_SPARK':
          return s.completedChambers >= 1;
        case 'CHAMBER_VETERAN':
          return s.completedChambers >= 3;
        case 'VIADUCT_ARCHITECT':
          return Boolean(s.gameCompleted || s.completedChambers >= s.totalChambers);
        case 'THERMAL_DISCIPLINE':
          return s.cleanSolves >= 1;
        case 'ZERO_BREACH_STREAK':
          return s.cleanSolves >= 3;
        case 'NO_FAIL_VICTORY':
          return Boolean(
            (s.gameCompleted || s.completedChambers >= s.totalChambers) &&
              s.totalFailures === 0
          );
        case 'SURGICAL_PRECISION':
          return s.parSolves >= 1;
        case 'HIGH_OUTPUT':
          return s.highestScore >= 750;
        case 'CUMULATIVE_MASTERY':
          return s.totalBestScore >= 2500;
        case 'CERTIFIED_OPERATOR':
          return Boolean(s.tutorialCompleted);
        default:
          return false;
      }
    }

    evaluateAchievements() {
      const newlyUnlocked = [];
      const now = Date.now();
      for (let i = 0; i < this.definitions.length; i++) {
        const def = this.definitions[i];
        if (this.unlocked[def.id]) continue;
        if (this.checkCondition(def.id)) {
          this.unlocked[def.id] = { unlockedAt: now };
          newlyUnlocked.push({ ...def, unlocked: true, unlockedAt: now });
        }
      }
      return newlyUnlocked;
    }

    recordAttemptStart(_levelId) {
      this.stats.totalAttempts += 1;
      this.attemptThermalFailed = false;
      const newlyUnlocked = this.evaluateAchievements();
      this.save();
      return { newlyUnlocked, stats: this.getStats() };
    }

    recordFailure(_levelId, _reason) {
      this.stats.totalFailures += 1;
      this.attemptThermalFailed = true;
      const newlyUnlocked = this.evaluateAchievements();
      this.save();
      return { newlyUnlocked, stats: this.getStats() };
    }

    recordHintUsed(_levelId) {
      this.stats.hintsUsed += 1;
      const newlyUnlocked = this.evaluateAchievements();
      this.save();
      return { newlyUnlocked, stats: this.getStats() };
    }

    recordTutorialCompleted() {
      this.stats.tutorialCompleted = true;
      const newlyUnlocked = this.evaluateAchievements();
      this.save();
      return { newlyUnlocked, stats: this.getStats() };
    }

    recordCompletion(details) {
      const d = details || {};
      const moves = nonNegInt(d.moves, 0);
      const rotations = nonNegInt(d.rotations, 0);
      const actions = moves + rotations;
      const parMoves =
        typeof d.parMoves === 'number' && d.parMoves > 0 ? d.parMoves : null;

      this.stats.totalMoves += moves;
      this.stats.totalRotations += rotations;
      if (!this.attemptThermalFailed) {
        this.stats.cleanSolves += 1;
      }
      if (parMoves !== null && actions > 0 && actions <= parMoves) {
        this.stats.parSolves += 1;
      }
      if (d.tutorialCompleted) {
        this.stats.tutorialCompleted = true;
      }

      const numericScore = nonNegInt(d.score, 0);
      if (numericScore > this.stats.highestScore) {
        this.stats.highestScore = numericScore;
      }

      // Sync progress if ProgressManager is attached
      const newlyUnlocked = this.syncFromProgress(d.progress || null, null, false);
      this.save();
      return {
        newlyUnlocked,
        stats: this.getStats(),
        achievements: this.getAchievements(),
      };
    }

    isUnlocked(achievementId) {
      return Boolean(this.unlocked[achievementId]);
    }

    getUnlockedCount() {
      return Object.keys(this.unlocked).length;
    }

    getStats() {
      return {
        ...this.stats,
        completedLevels: [...this.stats.completedLevels],
        bestScores: { ...this.stats.bestScores },
        unlockedAchievementsCount: this.getUnlockedCount(),
        totalAchievementsCount: this.definitions.length,
      };
    }

    getAchievements() {
      return this.definitions.map((def) => {
        const entry = this.unlocked[def.id] || null;
        return {
          ...def,
          unlocked: Boolean(entry),
          unlockedAt: entry ? entry.unlockedAt : null,
        };
      });
    }

    getState() {
      return {
        stats: this.getStats(),
        achievements: this.getAchievements(),
      };
    }

    reset() {
      this.attemptThermalFailed = false;
      this.stats = this.createDefaultStats();
      this.unlocked = {};
      if (typeof this.store.clearRaw === 'function') {
        this.store.clearRaw();
      }
      this.save();
      return this.getState();
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { AchievementManager };
  }

  if (global) {
    global.LaserViaduct = global.LaserViaduct || {};
    global.LaserViaduct.AchievementManager = AchievementManager;
  }
})(typeof window !== 'undefined' ? window : globalThis);
