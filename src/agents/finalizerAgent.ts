/**
 * Finalizer agent (Step 6/6).
 * Records the completed cycle into checkpoint.history, resets nextStep = 1,
 * increments currentCycle, and logs completion.
 * 
 * SonarQube compliance: only node: built-ins, pure JSON operations, no eval,
 * no unsafe shell strings, clear typed functions with low cognitive complexity.
 */

import type { CheckpointState, CycleRecord, StepResult, SonarReport, HygieneReport } from "../types.js";
import { loadCheckpoint, saveCheckpoint } from "../checkpoint.js";

/** Record a completed cycle into checkpoint history */
export function recordCompletedCycle(
  checkpoint: CheckpointState,
  steps: StepResult[],
  sonar: SonarReport,
  hygiene: HygieneReport,
  triageSummary: {
    critical: number;
    high: number;
    medium: number;
    low: number;
  },
  cycleDurationMs: number
): CheckpointState {
  const state = loadCheckpoint();

  // Create the cycle record
  const cycleRecord: CycleRecord = {
    cycle: state.currentCycle,
    completedAt: new Date().toISOString(),
    steps,
    sonarStatus: sonar,
    hygieneStatus: hygiene,
    triageSummary,
    totalDurationMs: cycleDurationMs,
  };

  // Add to history (prepend, so latest is at index 0)
  state.history.unshift(cycleRecord);

  // Keep only last 50 cycles to avoid unbounded growth
  if (state.history.length > 50) {
    state.history = state.history.slice(0, 50);
  }

  // Reset nextStep to 1 and increment currentCycle
  state.nextStep = 1;
  state.currentCycle += 1;

  // Save atomically
  saveCheckpoint(state);

  return state;
}

/** Reset checkpoint for a new cycle (called after step 6) */
export function resetCheckpointForNewCycle(): CheckpointState {
  const oldState = loadCheckpoint();
  const state: CheckpointState = {
    currentCycle: oldState.currentCycle + 1,
    completedSteps: [],
    nextStep: 1,
    startedAt: new Date().toISOString(),
    lastUpdatedAt: new Date().toISOString(),
    resumeCount: 0,
    stepData: new Map(),
    history: [...oldState.history],
  };
  saveCheckpoint(state);
  return state;
}

/** Get the cycle history */
export function getCycleHistory(): CycleRecord[] {
  const state = loadCheckpoint();
  return state.history;
}

/** Get the current cycle number */
export function getCurrentCycle(): number {
  const state = loadCheckpoint();
  return state.currentCycle;
}