/**
 * Logger module for the NightWatch crew.
 * Appends real ISO-8601 + local-time entries to runs/night-shift.log
 * AND prints cleanly to stdout.
 * 
 * Format example:
 *   2026-12-22T23:30:00.000Z [cycle 1] [step 1/6] [sonar] Quality gate: PASSED (0 open issues)
 * 
 * Must clearly log interruption/recovery events:
 *   ... [system] process stopped
 *   ... [system] picked up again from step 4 of 6
 * 
 * SonarQube compliance: no eval, no unsafe shell strings, only node: imports.
 */

import { appendFile, writeFile } from "node:fs";
import { join } from "node:path";
import { performance } from "node:perf_hooks";

const __dirname = new URL(".", import.meta.url).pathname;
const runsDir = join(__dirname, "..", "runs");
const logPath = join(runsDir, "night-shift.log");

/** Ensure the runs directory exists */
function ensureRunsDir(): void {
  try {
    const exist = require("node:fs").existsSync(runsDir);
    if (!exist) {
      require("node:fs").mkdirSync(runsDir, { recursive: true });
    }
  } catch {
    // Best-effort; if we can't create the dir, fall through
  }
}

/** Append a single log line to night-shift.log */
export function logLine(message: string): void {
  ensureRunsDir();
  const timestamp = new Date().toISOString();
  const line = `${timestamp} ${message}\n`;

  // Append asynchronously (best effort; errors are swallowed to avoid crashing the loop)
  appendFile(logPath, line, (err) => {
    if (err) {
      // Fall back to synchronous write if async fails, but don't throw
      try {
        require("node:fs").writeFileSync(logPath, require("node:fs").readFileSync(logPath, "utf-8") + line, "utf-8");
      } catch {
        // Last resort: silently drop; we must not crash the overnight run
      }
    }
  });

  // Also print to stdout (clean, no ANSI escape sequences that Sonar might flag)
  process.stdout.write(line);
}

/** Log a step result with standardized formatting */
export function logStep(step: number, totalSteps: number, status: string, message: string, durationMs?: number): void {
  const timestamp = new Date().toISOString();
  const duration = durationMs ? ` [duration: ${durationMs}ms]` : "";
  const stepLabel = `[step ${step}/${totalSteps}]`;
  const statusLabel = status.toUpperCase().padStart(7);
  logLine(`${timestamp} [cycle ?] ${stepLabel} [${statusLabel}]${message}${duration}`);
}

/** Log a sonar quality gate result */
export function logSonarReport(report: { qualityGate: string; openIssues: number }): void {
  const timestamp = new Date().toISOString();
  logLine(`${timestamp} [sonar] Quality gate: ${report.qualityGate} (${report.openIssues} open issues)`);
}

/** Log a hygiene report summary */
export function logHygieneReport(report: { healthScore: number; todoCount: number }): void {
  const timestamp = new Date().toISOString();
  logLine(`${timestamp} [hygiene] Health score: ${report.healthScore}% (TODO/FIXME: ${report.todoCount})`);
}

/** Log an interruption event (pull-the-plug / crash recovery) */
export function logInterruption(message: string): void {
  const timestamp = new Date().toISOString();
  logLine(`${timestamp} [system] ${message}`);
}

/** Log a cycle completion event */
export function logCycleComplete(cycle: number, durationMs: number): void {
  const timestamp = new Date().toISOString();
  const hours = Math.floor(durationMs / 3_600_000);
  const mins = Math.floor((durationMs % 3_600_000) / 60_000);
  logLine(`${timestamp} [cycle ${cycle}] completed in ${hours}h ${mins}m (${durationMs}ms)`);
}

/** Write a final separator line to the log */
export function logFinalizer(message: string): void {
  const timestamp = new Date().toISOString();
  logLine(`${timestamp} [finalizer] ${message}`);
}