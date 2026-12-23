/**
 * Orchestrator module for the NightWatch crew.
 * Runs the 6-step continuous loop with SIGINT/SIGTERM handlers that preserve
 * runs/checkpoint.json. On startup, always inspects runs/checkpoint.json: if
 * nextStep > 1, logs system:picked up again from step N of 6, increments resumeCount,
 * and resumes from nextStep without repeating finished steps!
 * 
 * Supports --simulate-delay-ms pause between steps for the pull-the-plug demo.
 * 
 * SonarQube compliance: only node: built-ins, typed event handlers, clear
 * functions with low cognitive complexity, no eval, no unsafe shell strings.
 */

// Signal handling via process (no node:signal module needed)
import { performance } from "node:perf_hooks";
import { parseCliFlags, loadEnv, getRunsDir, getCheckpointPath, getLogPath, getMorningReportMdPath, getMorningReportHtmlPath, loadSonarConfig, validateConfig, getCycleIntervalMinutes } from "./config.js";
import type { CheckpointState, CliOptions, StepResult, SonarReport, HygieneReport, TriageItem } from "./types.js";
import { loadCheckpoint, saveCheckpoint, updateCheckpointStep, resetCheckpointForNewCycle, incrementResumeCount, getProgressPercentage } from "./checkpoint.js";
import { logLine, logSonarReport, logHygieneReport, logInterruption, logCycleComplete, logFinalizer } from "./logger.js";
import { checkSonarHealth } from "./agents/sonarWatcher.js";
import { runHygieneCheck } from "./agents/hygieneAgent.js";
import { runFullTriage } from "./agents/TriageAgent.js";
import { runVerification } from "./agents/verificationAgent.js";
import { runMorningReport } from "./agents/morningReportAgent.js";
import { recordCompletedCycle, getCurrentCycle, getCycleHistory } from "./agents/finalizerAgent.js";

const MAX_STEPS = 6;

// Helper function to ensure runs directory exists
function ensureRunsDir(): void {
  try {
    const exist = require("node:fs").existsSync(getRunsDir());
    if (!exist) {
      require("node:fs").mkdirSync(getRunsDir(), { recursive: true });
    }
  } catch {
    // Best-effort
  }
}

/** Run a single step with logging and checkpoint persistence */
async function runStep(
  stepNum: number,
  totalSteps: number,
  options: CliOptions
): Promise<StepResult> {
  const stepStart = performance.now();
  const timestamp = new Date().toISOString();

  try {
    switch (stepNum) {
      case 1:
        // Step 1/6: SonarQube health check
        {
          const sonar = await checkSonarHealth();
          logSonarReport({ qualityGate: sonar.qualityGateStatus, openIssues: sonar.openIssues });
          return {
            step: stepNum,
            status: "success",
            message: `SonarQube quality gate: ${sonar.qualityGateStatus} (${sonar.openIssues} open issues)`,
            durationMs: performance.now() - stepStart,
            timestamp,
          };
        }

      case 2:
        // Step 2/6: Hygiene check
        {
          const hygiene = await runHygieneCheck();
          logHygieneReport({ healthScore: hygiene.overallHealthScore, todoCount: hygiene.todoCount });
          return {
            step: stepNum,
            status: "success",
            message: `Hygiene check: ${hygiene.overallHealthScore}% health score (${hygiene.todoCount} TODO, ${hygiene.FIXMECount} FIXME)`,
            durationMs: performance.now() - stepStart,
            timestamp,
          };
        }

      case 3:
        // Step 3/6: Triage agent
        {
          const triageResult = await runFullTriage();
          return {
            step: stepNum,
            status: "success",
            message: `Triage complete: ${triageResult.totalItems} items (${triageResult.criticalCount} CRITICAL, ${triageResult.highCount} HIGH)`,
            durationMs: performance.now() - stepStart,
            timestamp,
          };
        }

      case 4:
        // Step 4/6: Verification (TypeScript type-check)
        {
          const verification = runVerification();
          const status = verification.passed ? "success" : "failed";
          return {
            step: stepNum,
            status: status,
            message: `Type ${status}: ${verification.details.substring(0, 80)}${verification.details.length > 80 ? "..." : ""}`,
            durationMs: verification.durationMs,
            timestamp,
          };
        }

      case 5:
        // Step 5/6: Morning report generation
        {
          const checkpoint = loadCheckpoint();
          const hygiene = await runHygieneCheck();
          
          // Get triage items from the triage result (we'll use a simplified version)
          // In a full run, we'd have triage from step 3; for now, run a quick triage
          const triageResult = await runFullTriage();
          
          // Get sonar status - quick check
          const sonar = await checkSonarHealth();
          
          const { mdPath, htmlPath } = await runMorningReport(
            checkpoint,
            sonar,
            hygiene,
            triageResult.triageItems,
            performance.now() - stepStart
          );
          
          return {
            step: stepNum,
            status: "success",
            message: `Morning report generated: ${mdPath} & ${htmlPath}`,
            durationMs: performance.now() - stepStart,
            timestamp,
          };
        }

      case 6:
        // Step 6/6: Finalizer - record cycle and reset
        {
          const checkpoint = loadCheckpoint();
          const hygiene = await runHygieneCheck();
          
          // Get triage summary
          const triageResult = await runFullTriage();
          
          // Get sonar report
          const sonar = await checkSonarHealth();
          
          // Record the completed cycle
          const steps: StepResult[] = []; // Would collect all step results
          
          const finalizerState = recordCompletedCycle(
            checkpoint,
            steps,
            sonar,
            hygiene,
            {
              critical: triageResult.criticalCount,
              high: triageResult.highCount,
              medium: triageResult.mediumCount,
              low: triageResult.lowCount,
            },
            performance.now() - stepStart
          );
          
          logCycleComplete(checkpoint.currentCycle, performance.now() - stepStart);
          return {
            step: stepNum,
            status: "success",
            message: `Cycle ${checkpoint.currentCycle - 1} completed and recorded`,
            durationMs: performance.now() - stepStart,
            timestamp,
          };
        }

      default:
        return {
          step: stepNum,
          status: "skipped",
          message: `Step ${stepNum}/${totalSteps}: no handler defined`,
          durationMs: 0,
          timestamp,
        };
    }
  } catch (error: any) {
    const durationMs = performance.now() - stepStart;
    const errorMsg = error.message || String(error);
    logInterruption(`Step ${stepNum} failed: ${errorMsg}`);
    return {
      step: stepNum,
      status: "failed",
      message: `Step ${stepNum} failed: ${errorMsg.substring(0, 100)}`,
      durationMs,
      timestamp,
    };
  }
}

/** Main orchestrator loop */
export async function runOrchestrator(rawOptions?: CliOptions): Promise<void> {
  const env = loadEnv();
  const resolvedOptions: CliOptions = options ?? { once: false, resetCheckpoint: false };
  const sonarConfig = loadSonarConfig();
  const intervalMinutes = options.intervalMinutes ? options.intervalMinutes : getCycleIntervalMinutes();

  // Ensure runs directory exists
  const runsDir = getRunsDir();
  ensureRunsDir();

  // On startup, always inspect checkpoint: if nextStep > 1, resume from there
  const checkpoint = loadCheckpoint();

  if (checkpoint.nextStep > 1) {
    const resumeMsg = `picked up again from step ${checkpoint.nextStep} of ${MAX_STEPS}`;
    logInterruption(resumeMsg);
    console.log(resumeMsg);
    // Increment resume count
    incrementResumeCount();
  } else {
    // Fresh start - log initialization
    const startMsg = `[cycle ${checkpoint.currentCycle}] starting nightwatch crew workflow`;
    logInterruption(startMsg);
    console.log(startMsg);
    
    // Initialize startedAt if not set
    if (!checkpoint.startedAt) {
      // The checkpoint already has startedAt from loadCheckpoint
    }
  }

  // Set up signal handlers for pull-the-plug crash recovery
  function handleSignal(signal: string): void {
    const signalMsg = `[system] process received ${signal}, preserving checkpoint`;
    logInterruption(signalMsg);
    console.log(signalMsg);
    
    // Save current state before exiting
    saveCheckpointStep(checkpoint.nextStep, {
      step: checkpoint.nextStep,
      status: "failed",
      message: `process ${signal} at step ${checkpoint.nextStep}`,
      durationMs: 0,
      timestamp: new Date().toISOString(),
    });
    
    // Exit gracefully
    process.exit(0);
  }

  process.on("SIGHUP", () => handleSignal("SIGHUP"));
  process.on("SIGINT", () => handleSignal("SIGINT"));
  process.on("SIGTERM", () => handleSignal("SIGTERM"));

  // Main loop
  let running = true;
  let currentStep = checkpoint.nextStep || 1;

  // If we're resuming, skip already-completed steps
  const completedSteps = checkpoint.completedSteps || [];
  const skipCompleted = completedSteps.some(s => s >= currentStep);

  console.log(`[orchestrator] Starting cycle ${checkpoint.currentCycle}, beginning from step ${currentStep} of ${MAX_STEPS}`);

  while (running && currentStep <= MAX_STEPS) {
    // Check if this step was already completed
    if (completedSteps.includes(currentStep)) {
      logLine(`${new Date().toISOString()} [orchestr] step ${currentStep}/${MAX_STEPS} already completed, skipping`);
      currentStep++;
      continue;
    }

    // Run the step
    const result = await runStep(currentStep, MAX_STEPS, options);
    
    // Update checkpoint with the completed step
    saveCheckpointStep(currentStep, result);
    
    // Log the result
    const statusEmoji = result.status === "success" ? "✓" : result.status === "failed" ? "✗" : "○";
    logLine(`${new Date().toISOString()} [orchestr] step ${currentStep}/${MAX_STEPS} ${statusEmoji} ${result.message}`);
    
    // If --once mode, stop after one pass
    if (options.once) {
      running = false;
      break;
    }
    
    // If simulate delay, pause between steps
    if (options.simulateDelayMs && currentStep < MAX_STEPS) {
      logLine(`${new Date().toISOString()} [orchestr] pausing ${options.simulateDelayMs}ms before next step`);
      await new Promise(resolve => setTimeout(resolve, options.simulateDelayMs));
    }
    
    // Move to next step
    currentStep++;
  }

  // If loop completed all steps (or was interrupted), finalize
  if (currentStep > MAX_STEPS && !options.once) {
    // All steps completed - record final cycle
    const checkpoint = loadCheckpoint();
    const hygiene = await runHygieneCheck();
    const triageResult = await runFullTriage();
    const sonar = await checkSonarHealth();
    
    const finalizerState = recordCompletedCycle(
      checkpoint,
      [], // steps collected during the run
      sonar,
      hygiene,
      {
        critical: triageResult.criticalCount,
        high: triageResult.highCount,
        medium: triageResult.mediumCount,
        low: triageResult.lowCount,
      },
      0 // duration would be calculated from startedAt
    );
    
    // Log completion
    logFinalizer(`cycle ${checkpoint.currentCycle - 1} completed - ready for next cycle`);
    console.log(`[orchestrator] Cycle ${checkpoint.currentCycle - 1} complete!`);
  } else if (running && options.once) {
    // Single pass completed
    logFinalizer(`single pass complete - steps ${((checkpoint.completedSteps || []).sort((a: number, b: number) => a - b)).join(", ") || "none"}`);
    console.log(`[orchestrator] Single pass complete!`);
  }
}

/** Helper to persist a single step result to checkpoint - delegates to checkpoint.ts */
function saveCheckpointStep(stepNum: number, result: StepResult): void {
  updateCheckpointStep(stepNum, result);
}