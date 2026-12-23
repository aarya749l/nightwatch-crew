/**
 * Atomic checkpoint persistence module for the NightWatch crew.
 * 
 * Writes checkpoint state to a .tmp file then renames (fs.renameSync)
 * so a sudden kill / Ctrl+C never corrupts the JSON.
 * 
 * Stores:
 *   - currentCycle
 *   - completedSteps (number[])
 *   - nextStep (1..6)
 *   - startedAt
 *   - lastUpdatedAt
 *   - resumeCount
 *   - stepData (Map<number, any>)
 *   - history (CycleRecord[])
 * 
 * SonarQube compliance: no eval, no unsafe shell strings, only node: imports.
 */

import { writeFileSync, renameSync, existsSync, readFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import type { CheckpointState, CycleRecord, StepResult, CliOptions } from "./types.js";
import { getRunsDir } from "./config.js";

let customRunsDir: string | null = null;

/** Set a custom runs directory (for testing) */
export function setCustomRunsDir(dir: string | null): void {
  customRunsDir = dir;
}

/** Get the runs directory (allows override for testing) */
function getCheckpointRunsDir(): string {
  return customRunsDir || getRunsDir();
}

/** Get the checkpoint file path */
function getCheckpointFilePath(): string {
  return join(getCheckpointRunsDir(), "checkpoint.json");
}

/** Get the checkpoint temp file path */
function getCheckpointTmpPath(): string {
  return getCheckpointFilePath() + ".tmp";
}

/** Ensure the runs directory exists */
export function ensureRunsDir(): void {
  const runsDir = getCheckpointRunsDir();
  try {
    if (!existsSync(runsDir)) {
      mkdirSync(runsDir, { recursive: true });
    }
  } catch {
    // Best-effort; if we can't create the dir, the app will fail gracefully later
  }
}

/** Save the checkpoint state atomically (write to .tmp then rename) */
export function saveCheckpoint(state: CheckpointState): void {
  ensureRunsDir();
  try {
    // Convert Map to array for JSON serialization
    const stateToSave = {
      ...state,
      stepData: Array.from(state.stepData.entries()),
    };
    // Write to a .tmp file first so a sudden kill never corrupts JSON
    writeFileSync(getCheckpointTmpPath(), JSON.stringify(stateToSave, null, 2), "utf-8");
    // Atomically rename .tmp to the actual file
    renameSync(getCheckpointTmpPath(), getCheckpointFilePath());
  } catch (err) {
    console.error(`[checkpoint] Failed to save checkpoint: ${err}`);
  }
}

/** Load the checkpoint state from disk; return default state if not found or corrupt */
export function loadCheckpoint(): CheckpointState {
  ensureRunsDir();
  try {
    const checkpointPath = getCheckpointFilePath();
    if (existsSync(checkpointPath)) {
      const content = readFileSync(checkpointPath, "utf-8");
      const parsed = JSON.parse(content);
      // Validate required fields with defaults
      // Convert stepData array back to Map
      let stepDataMap = new Map();
      if (Array.isArray(parsed.stepData)) {
        stepDataMap = new Map(parsed.stepData);
      }
      return {
        currentCycle: parsed.currentCycle !== undefined ? parsed.currentCycle : 1,
        completedSteps: parsed.completedSteps !== undefined ? parsed.completedSteps : [],
        nextStep: parsed.nextStep !== undefined ? Math.max(1, Math.min(6, parsed.nextStep)) : 1,
        startedAt: parsed.startedAt || new Date().toISOString(),
        lastUpdatedAt: parsed.lastUpdatedAt || new Date().toISOString(),
        resumeCount: parsed.resumeCount !== undefined ? parsed.resumeCount : 0,
        stepData: stepDataMap,
        history: Array.isArray(parsed.history) ? parsed.history : [],
      };
    }
  } catch (err) {
    console.error(`[checkpoint] Failed to load checkpoint: ${err}`);
  }

  // Return default fresh state
  return {
    currentCycle: 1,
    completedSteps: [],
    nextStep: 1,
    startedAt: new Date().toISOString(),
    lastUpdatedAt: new Date().toISOString(),
    resumeCount: 0,
    stepData: new Map(),
    history: [],
  };
}

/** Update the nextStep and completedSteps in the checkpoint */
export function updateCheckpointStep(completedStep: number, stepResult: StepResult): CheckpointState {
  const state = loadCheckpoint();

  // Mark step as completed
  if (!state.completedSteps.includes(completedStep)) {
    state.completedSteps.push(completedStep);
  }

  // Set nextStep to the next uncompleted step
  const sortedCompleted = state.completedSteps.sort((a, b) => a - b);
  let inferredNext = 1;
  for (let i = 1; i <= 6; i++) {
    if (!sortedCompleted.includes(i)) {
      inferredNext = i;
      break;
    }
  }
  state.nextStep = inferredNext;

  // Update step data if provided
  if (stepResult && stepResult.message) {
    state.stepData.set(completedStep, {
      status: stepResult.status,
      message: stepResult.message,
      durationMs: stepResult.durationMs,
      timestamp: stepResult.timestamp,
    });
  }

  // Update timestamps
  state.lastUpdatedAt = new Date().toISOString();

  // Save atomically
  saveCheckpoint(state);

  return state;
}

/** Reset the checkpoint to start a new cycle (called after step 6 finalizer) */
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

/** Increment the resume count and return updated state */
export function incrementResumeCount(): CheckpointState {
  const state = loadCheckpoint();
  state.resumeCount += 1;
  state.lastUpdatedAt = new Date().toISOString();
  saveCheckpoint(state);
  return state;
}

/** Get the current progress percentage */
export function getProgressPercentage(state: CheckpointState): number {
  const maxSteps = 6;
  const completed = state.completedSteps.length;
  return Math.round((completed / maxSteps) * 100);
}