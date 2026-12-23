/**
 * Verification agent (Step 4/6).
 * Runs `node tsc --noEmit` via execFileSync (safe, no shell injection)
 * and captures pass/fail status and duration.
 * 
 * SonarQube compliance: only node: built-in imports (execFileSync),
 * no eval, no unsafe shell command strings, typed process output.
 */

import { execFileSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import type { VerificationResult } from "../types.js";
import { loadEnv } from "../config.js";

/** Run TypeScript type-check via tsc --noEmit */
export function runTypeCheck(): VerificationResult {
  const startTime = performance.now();

  try {
    // Use execFileSync with explicit args array (NO shell injection possible)
    const stdout = execFileSync("node", [
      "node_modules/typescript/bin/tsc",
      "--noEmit",
    ], {
      encoding: "utf-8",
      maxBuffer: 10 * 1024 * 1024, // 10MB buffer for large projects
      timeout: 300_000, // 5 minute timeout
    });

    // If we get here, typecheck passed (tsc exits 0 on success)
    const durationMs = Math.round(performance.now() - startTime);

    return {
      type: "typescript",
      passed: true,
      durationMs,
      details: "TypeScript type-check passed with no errors",
    };
  } catch (error: any) {
    const durationMs = Math.round(performance.now() - startTime);

    // tsc exits with code 2 on type errors, 1 on internal errors
    const passed = error.status === 0 || error.status === undefined;

    // Extract meaningful error details (first few lines, truncated)
    let details = "TypeScript type-check failed";
    if (error.stdout) {
      const stdoutLines = error.stdout.split("\n").slice(0, 10).join("\n");
      details = `TypeScript errors: ${stdoutLines.substring(0, 500)}`;
    } else if (error.message) {
      details = error.message.substring(0, 500);
    }

    return {
      type: "typescript",
      passed: false,
      durationMs,
      details,
    };
  }
}

/** Run a quick lint/check verification */
export function runVerification(): VerificationResult {
  return runTypeCheck();
}

/** Check if the project has passed all verification steps */
export function verifyResult(result: VerificationResult): boolean {
  return result.passed;
}