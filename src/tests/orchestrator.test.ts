/**
 * Unit tests for orchestrator module.
 * Tests the 6-step workflow and checkpoint resume logic.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { join } from "node:path";
import { writeFileSync, unlinkSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { loadCheckpoint, saveCheckpoint, resetCheckpointForNewCycle, incrementResumeCount, setCustomRunsDir } from "../checkpoint";
import { CheckpointState, StepResult, CliOptions } from "../types";

const TEST_RUNS_DIR = join(process.cwd(), "test-runs-orchestrator");
const TEST_CHECKPOINT_PATH = join(TEST_RUNS_DIR, "checkpoint.json");

function cleanup(): void {
  try {
    if (existsSync(TEST_RUNS_DIR)) {
      rmSync(TEST_RUNS_DIR, { recursive: true });
    }
  } catch {
    // Ignore
  }
}

describe("orchestrator checkpoint resume logic", () => {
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

  it("should start at step 1 for fresh checkpoint", () => {
    const state = loadCheckpoint();
    expect(state.nextStep).toBe(1);
    expect(state.currentCycle).toBe(1);
  });

  it("should resume from nextStep > 1", () => {
    const resumeState: CheckpointState = {
      currentCycle: 1,
      completedSteps: [1, 2, 3],
      nextStep: 4,
      startedAt: "2026-01-01T00:00:00.000Z",
      lastUpdatedAt: "2026-01-01T00:30:00.000Z",
      resumeCount: 1,
      stepData: new Map(),
      history: []
    };
    saveCheckpoint(resumeState);

    const loaded = loadCheckpoint();
    expect(loaded.nextStep).toBe(4);
    expect(loaded.completedSteps).toEqual([1, 2, 3]);
    expect(loaded.resumeCount).toBe(1);
  });

  it("should increment resumeCount on crash recovery", () => {
    const state = loadCheckpoint();
    const initialCount = state.resumeCount;
    
    incrementResumeCount();
    const after = loadCheckpoint();
    
    expect(after.resumeCount).toBe(initialCount + 1);
  });

  it("should skip completed steps on resume", () => {
    const resumeState: CheckpointState = {
      currentCycle: 1,
      completedSteps: [1, 2],
      nextStep: 3,
      startedAt: "2026-01-01T00:00:00.000Z",
      lastUpdatedAt: "2026-01-01T00:10:00.000Z",
      resumeCount: 0,
      stepData: new Map(),
      history: []
    };
    saveCheckpoint(resumeState);

    const loaded = loadCheckpoint();
    
    // Simulate step skipping logic
    const currentStep = loaded.nextStep;
    const completedSteps = loaded.completedSteps || [];
    const skipCompleted = completedSteps.some(s => s >= currentStep);
    
    expect(skipCompleted).toBe(false);
    expect(currentStep).toBe(3);
  });

  it("should record step results in stepData", () => {
    const state: CheckpointState = {
      currentCycle: 1,
      completedSteps: [],
      nextStep: 1,
      startedAt: "2026-01-01T00:00:00.000Z",
      lastUpdatedAt: "2026-01-01T00:00:00.000Z",
      resumeCount: 0,
      stepData: new Map(),
      history: []
    };
    saveCheckpoint(state);

    const stepResult: StepResult = {
      step: 1,
      status: "success",
      message: "SonarQube quality gate: PASS (0 open issues)",
      durationMs: 1234,
      timestamp: "2026-01-01T00:01:00.000Z"
    };

    // Update checkpoint with step result
    const loaded = loadCheckpoint();
    loaded.completedSteps.push(1);
    loaded.nextStep = 2;
    loaded.stepData.set(1, stepResult);
    loaded.lastUpdatedAt = new Date().toISOString();
    saveCheckpoint(loaded);

    const after = loadCheckpoint();
    expect(after.completedSteps).toContain(1);
    expect(after.nextStep).toBe(2);
    // stepData stores stepResult without the step property (key is the step)
    const storedResult = after.stepData.get(1);
    expect(storedResult).toBeDefined();
    expect(storedResult!.status).toBe("success");
    expect(storedResult!.message).toBe("SonarQube quality gate: PASS (0 open issues)");
    expect(storedResult!.durationMs).toBe(1234);
    expect(storedResult!.timestamp).toBe("2026-01-01T00:01:00.000Z");
  });

  it("should complete all 6 steps and reset for next cycle", () => {
    // First add a cycle to history (simulating recordCompletedCycle)
    const cycleRecord = {
      cycle: 1,
      completedAt: "2026-01-01T01:00:00.000Z",
      steps: [],
      sonarStatus: { projectKey: "test", qualityGateStatus: "PASS" as const, openIssues: 0, blockedIssues: 0, criticalIssues: 0, recentAnalysis: "2026-01-01T00:00:00.000Z" },
      hygieneStatus: { totalJSFiles: 0, totalTSFiles: 0, todoCount: 0, FIXMECount: 0, envIgnored: true, licenseExists: true, dependencyCount: 0, overallHealthScore: 100 },
      triageSummary: { critical: 0, high: 0, medium: 0, low: 0 },
      totalDurationMs: 3600000,
    };
    
    const fullState: CheckpointState = {
      currentCycle: 1,
      completedSteps: [1, 2, 3, 4, 5, 6],
      nextStep: 1,
      startedAt: "2026-01-01T00:00:00.000Z",
      lastUpdatedAt: "2026-01-01T01:00:00.000Z",
      resumeCount: 0,
      stepData: new Map(),
      history: [cycleRecord]
    };
    saveCheckpoint(fullState);

    const before = loadCheckpoint();
    expect(before.completedSteps.length).toBe(6);
    expect(before.nextStep).toBe(1);
    expect(before.history.length).toBe(1);

    // After full cycle, reset for next cycle
    resetCheckpointForNewCycle();
    
    const after = loadCheckpoint();
    expect(after.currentCycle).toBe(2);
    expect(after.completedSteps).toEqual([]);
    expect(after.nextStep).toBe(1);
    expect(after.history.length).toBe(1); // History preserved
    expect(after.history[0].cycle).toBe(1);
  });

  it("should handle multiple crash-resume cycles", () => {
    // First crash at step 3
    let state: CheckpointState = {
      currentCycle: 1,
      completedSteps: [1, 2],
      nextStep: 3,
      startedAt: "2026-01-01T00:00:00.000Z",
      lastUpdatedAt: "2026-01-01T00:15:00.000Z",
      resumeCount: 0,
      stepData: new Map(),
      history: []
    };
    saveCheckpoint(state);

    // Resume and crash again at step 5
    state = loadCheckpoint();
    state.completedSteps.push(3, 4);
    state.nextStep = 5;
    state.lastUpdatedAt = "2026-01-01T00:45:00.000Z";
    // Save the state with completed steps first
    saveCheckpoint(state);
    // Then increment resume count (it will load the saved state, increment, and save again)
    incrementResumeCount();

    const afterSecondCrash = loadCheckpoint();
    expect(afterSecondCrash.completedSteps).toEqual([1, 2, 3, 4]);
    expect(afterSecondCrash.nextStep).toBe(5);
    expect(afterSecondCrash.resumeCount).toBe(1);
  });

  it("should preserve history across cycles", () => {
    // Create cycle records for history
    const cycle1Record = {
      cycle: 1,
      completedAt: "2026-01-01T01:00:00.000Z",
      steps: [],
      sonarStatus: { projectKey: "test", qualityGateStatus: "PASS" as const, openIssues: 0, blockedIssues: 0, criticalIssues: 0, recentAnalysis: "2026-01-01T00:00:00.000Z" },
      hygieneStatus: { totalJSFiles: 0, totalTSFiles: 0, todoCount: 0, FIXMECount: 0, envIgnored: true, licenseExists: true, dependencyCount: 0, overallHealthScore: 100 },
      triageSummary: { critical: 0, high: 0, medium: 0, low: 0 },
      totalDurationMs: 3600000,
    };
    
    const cycle2Record = {
      cycle: 2,
      completedAt: "2026-01-01T02:00:00.000Z",
      steps: [],
      sonarStatus: { projectKey: "test", qualityGateStatus: "PASS" as const, openIssues: 0, blockedIssues: 0, criticalIssues: 0, recentAnalysis: "2026-01-01T01:00:00.000Z" },
      hygieneStatus: { totalJSFiles: 0, totalTSFiles: 0, todoCount: 0, FIXMECount: 0, envIgnored: true, licenseExists: true, dependencyCount: 0, overallHealthScore: 100 },
      triageSummary: { critical: 0, high: 0, medium: 0, low: 0 },
      totalDurationMs: 3600000,
    };
    
    const cycle1State: CheckpointState = {
      currentCycle: 1,
      completedSteps: [1, 2, 3, 4, 5, 6],
      nextStep: 1,
      startedAt: "2026-01-01T00:00:00.000Z",
      lastUpdatedAt: "2026-01-01T01:00:00.000Z",
      resumeCount: 0,
      stepData: new Map(),
      history: [cycle1Record]
    };
    saveCheckpoint(cycle1State);

    resetCheckpointForNewCycle();

    // Second cycle - now has history from cycle 1
    const cycle2State = loadCheckpoint();
    cycle2State.completedSteps = [1, 2, 3, 4, 5, 6];
    cycle2State.nextStep = 1;
    cycle2State.lastUpdatedAt = "2026-01-01T02:00:00.000Z";
    cycle2State.history = [cycle2Record, cycle1Record]; // Prepend new cycle record
    saveCheckpoint(cycle2State);

    resetCheckpointForNewCycle();

    const afterCycle2 = loadCheckpoint();
    expect(afterCycle2.currentCycle).toBe(3);
    expect(afterCycle2.history.length).toBe(2);
    expect(afterCycle2.history[0].cycle).toBe(2);
    expect(afterCycle2.history[1].cycle).toBe(1);
  });
});