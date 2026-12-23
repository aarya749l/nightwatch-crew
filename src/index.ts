/**
 * NightWatch crew - Clean CLI entrypoint.
 * Wires config, logger, checkpoint, and orchestrator.
 * 
 * SonarQube compliance: no hardcoded secrets, no eval, only node: imports,
 * small entrypoint with clear typed function calls, low cognitive complexity.
 */

import { parseCliFlags } from "./config.js";
import { ensureRunsDir } from "./checkpoint.js";
import { logLine } from "./logger.js";
import { runOrchestrator } from "./orchestrator.js";

/** Main entrypoint for the NightWatch crew application */
async function main(): Promise<void> {
  // Parse CLI flags
  const options = parseCliFlags();

  // Ensure runs directory exists
  ensureRunsDir();

  // Log startup information (no secrets!)
  const startupMsg = `[cli] NightWatch crew starting with options: once=${options.once}, simulateDelayMs=${options.simulateDelayMs}, intervalMinutes=${options.intervalMinutes}, resetCheckpoint=${options.resetCheckpoint}`;
  logLine(startupMsg);
  console.log(startupMsg);

  // If --reset-checkpoint is set, reset to fresh state
  if (options.resetCheckpoint) {
    const { resetCheckpointForNewCycle } = await import("./agents/finalizerAgent.js");
    resetCheckpointForNewCycle();
    logLine("[cli] Checkpoint reset to fresh state");
    console.log("[cli] Checkpoint reset to fresh state");
  }

  // Run the orchestrator loop
  try {
    await runOrchestrator(options);
  } catch (error: any) {
    const errorMsg = `[cli] Unexpected error: ${error.message || error}`;
    logLine(errorMsg);
    console.error(errorMsg);
    process.exit(1);
  }
}

// Entry point
main()
  .then(() => {
    // Graceful exit
    process.exit(0);
  })
  .catch((error: any) => {
    console.error(`Fatal error: ${error.message || error}`);
    process.exit(1);
  });