/**
 * Unit tests for checkpoint persistence module.
 * Tests atomic write, load, and resume functionality.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { join } from "node:path";
import { writeFileSync, unlinkSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { loadCheckpoint, saveCheckpoint, updateCheckpointStep, resetCheckpointForNewCycle, incrementResumeCount, setCustomRunsDir } from "../checkpoint";
import { CheckpointState, StepResult } from "../types";

const TEST_RUNS_DIR = join(process.cwd(), "test-runs");
const TEST_CHECKPOINT_PATH = join(TEST_RUNS_DIR, "checkpoint.json");
const TEST_CHECKPOINT_TMP_PATH = TEST_CHECKPOINT_PATH + ".tmp";

function cleanup(): void {
  try {
    if (existsSync(TEST_CHECKPOINT_TMP_PATH)) {
      unlinkSync(TEST_CHECKPOINT_TMP_PATH);
    }
    if (existsSync(TEST_CHECKPOINT_PATH)) {
      unlinkSync(TEST_CHECKPOINT_PATH);
    }
    if (existsSync(TEST_RUNS_DIR)) {
      rmSync(TEST_RUNS_DIR, { recursive: true });
    }
  } catch {
    // Ignore cleanup errors
  }
}

describe("checkpoint module", () => {
  beforeEach(() => {
    cleanup();
    // Set custom runs directory for test isolation
    setCustomRunsDir(TEST_RUNS_DIR);
  });

  afterEach(() => {
    cleanup();
    // Reset to default runs directory
    setCustomRunsDir(null);
  });

  it("should return default state when no checkpoint exists", () => {
    const state = loadCheckpoint();
    expect(state.currentCycle).toBe(1);
    expect(state.completedSteps).toEqual([]);
    expect(state.nextStep).toBe(1);
    expect(state.resumeCount).toBe(0);
    expect(Array.isArray(state.history)).toBe(true);
    expect(typeof state.startedAt).toBe("string");
  });

  it("should save and load checkpoint atomically", () => {
    const testState: CheckpointState = {
      currentCycle: 3,
      completedSteps: [1, 2, 3],
      nextStep: 4,
      startedAt: "2026-01-01T00:00:00.000Z",
      lastUpdatedAt: "2026-01-01T01:00:00.000Z",
      resumeCount: 2,
      stepData: new Map([[1, { step: 1, status: "success", message: "ok", durationMs: 100, timestamp: "2026-01-01T00:00:00.000Z" }]]),
      history: []
    };

    saveCheckpoint(testState);
    const loaded = loadCheckpoint();

    expect(loaded.currentCycle).toBe(3);
    expect(loaded.completedSteps).toEqual([1, 2, 3]);
    expect(loaded.nextStep).toBe(4);
    expect(loaded.resumeCount).toBe(2);
    expect(loaded.startedAt).toBe("2026-01-01T00:00:00.000Z");
  });

  it("should update a single step and advance nextStep", () => {
    const initial: CheckpointState = {
      currentCycle: 1,
      completedSteps: [],
      nextStep: 1,
      startedAt: "2026-01-01T00:00:00.000Z",
      lastUpdatedAt: "2026-01-01T00:00:00.000Z",
      resumeCount: 0,
      stepData: new Map(),
      history: []
    };
    saveCheckpoint(initial);

    const stepResult: StepResult = {
      step: 1,
      status: "success",
      message: "Step 1 completed",
      durationMs: 150,
      timestamp: "2026-01-01T00:01:00.000Z"
    };

    updateCheckpointStep(1, stepResult);
    const loaded = loadCheckpoint();

    expect(loaded.completedSteps).toContain(1);
    expect(loaded.nextStep).toBe(2);
    // stepData stores stepResult without the step property (key is the step)
    const storedResult = loaded.stepData.get(1);
    expect(storedResult).toBeDefined();
    expect(storedResult!.status).toBe("success");
    expect(storedResult!.message).toBe("Step 1 completed");
    expect(storedResult!.durationMs).toBe(150);
    expect(storedResult!.timestamp).toBe("2026-01-01T00:01:00.000Z");
  });

  it("should increment resume count on reset", () => {
    const state = loadCheckpoint();
    const initialResumeCount = state.resumeCount;
    
    incrementResumeCount();
    const afterIncrement = loadCheckpoint();
    
    expect(afterIncrement.resumeCount).toBe(initialResumeCount + 1);
  });

  it("should reset checkpoint for new cycle", () => {
    const oldState: CheckpointState = {
      currentCycle: 1,
      completedSteps: [1, 2, 3, 4, 5, 6],
      nextStep: 1,
      startedAt: "2026-01-01T00:00:00.000Z",
      lastUpdatedAt: "2026-01-01T01:00:00.000Z",
      resumeCount: 1,
      stepData: new Map(),
      history: [{
        cycle: 1,
        completedAt: "2026-01-01T01:00:00.000Z",
        totalDurationMs: 3600000,
        qualityGateStatus: "PASS",
        triageSummary: { critical: 0, high: 0, medium: 0, low: 0 },
        healthScore: 85,
        steps: []
      }]
    };
    saveCheckpoint(oldState);

    resetCheckpointForNewCycle();
    const newState = loadCheckpoint();

    expect(newState.currentCycle).toBe(2);
    expect(newState.completedSteps).toEqual([]);
    expect(newState.nextStep).toBe(1);
    expect(newState.resumeCount).toBe(0);
    expect(newState.history.length).toBe(1); // History preserved
    expect(newState.history[0].cycle).toBe(1);
  });

  it("should handle corrupted JSON gracefully", () => {
    // Create a corrupted checkpoint file
    mkdirSync(TEST_RUNS_DIR, { recursive: true });
    writeFileSync(TEST_CHECKPOINT_PATH, "{ invalid json }", "utf-8");

    const state = loadCheckpoint();
    expect(state.currentCycle).toBe(1);
    expect(state.completedSteps).toEqual([]);
    expect(state.nextStep).toBe(1);
  });

  it("should not leave .tmp file on successful write", () => {
    const testState: CheckpointState = {
      currentCycle: 1,
      completedSteps: [1],
      nextStep: 2,
      startedAt: "2026-01-01T00:00:00.000Z",
      lastUpdatedAt: "2026-01-01T00:01:00.000Z",
      resumeCount: 0,
      stepData: new Map(),
      history: []
    };

    saveCheckpoint(testState);
    expect(existsSync(TEST_CHECKPOINT_PATH)).toBe(true);
    expect(existsSync(TEST_CHECKPOINT_TMP_PATH)).toBe(false);
  });
});