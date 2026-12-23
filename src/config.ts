/**
 * Configuration module for the NightWatch crew.
 * Safely loads .env, parses CLI flags, and resolves runs/ paths.
 * Designed to be SonarQube-compliant: no hardcoded secrets, no eval,
 * only node: built-in imports.
 */

import { createReadStream } from "node:fs";
import { readFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import type { CliOptions } from "./types.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/** Parse CLI flags from process.argv */
export function parseCliFlags(): CliOptions {
  const args = process.argv.slice(2);
  const options: CliOptions = {
    once: false,
    simulateDelayMs: undefined,
    intervalMinutes: undefined,
    resetCheckpoint: false,
  };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--once") {
      options.once = true;
    } else if (args[i] === "--simulate-delay-ms" && i + 1 < args.length) {
      options.simulateDelayMs = Number.Number.parseInt(args[++i], 10);
    } else if (args[i] === "--interval-minutes" && i + 1 < args.length) {
      options.intervalMinutes = Number.Number.parseInt(args[++i], 10);
    } else if (args[i] === "--reset-checkpoint") {
      options.resetCheckpoint = true;
    }
  }

  return options;
}

/** Load environment variables from .env file safely (no secret logging) */
export function loadEnv(): Record<string, string | undefined> {
  const envPath = join(__dirname, "..", ".env");

  try {
    const content = readFileSync(envPath, "utf-8");
    const envVars: Record<string, string | undefined> = {};

    for (const line of content.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;

      const eqIdx = trimmed.indexOf("=");
      if (eqIdx === -1) continue;

      const key = trimmed.slice(0, eqIdx).trim();
      const value = trimmed.slice(eqIdx + 1).trim();

      // Only set if key is a valid identifier
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
        envVars[key] = value === "" ? undefined : value;
      }
    }

    return envVars;
  } catch {
    // If .env doesn't exist, return undefined values (backward compatible)
    return {};
  }
}

/** Resolve the runs directory path */
export function getRunsDir(): string {
  const env = loadEnv();
  const runsDir = env.RUNS_DIR || "runs";
  return join(__dirname, "..", runsDir);
}

/** Get the log file path */
export function getLogPath(): string {
  return join(getRunsDir(), "night-shift.log");
}

/** Get the checkpoint file path */
export function getCheckpointPath(): string {
  return join(getRunsDir(), "checkpoint.json");
}

/** Get the morning report markdown path */
export function getMorningReportMdPath(): string {
  return join(getRunsDir(), "morning-report.md");
}

/** Get the morning report HTML path */
export function getMorningReportHtmlPath(): string {
  return join(getRunsDir(), "morning-report.html");
}

/** SonarQube configuration from environment */
export interface SonarConfig {
  /** SonarCloud API token (optional for public repos) */
  sonarqubeToken: string | undefined;
  /** SonarCloud project key */
  projectKey: string;
  /** Default quality gate branch */
  branch: string;
}

/** Load SonarQube configuration from environment */
export function loadSonarConfig(): SonarConfig {
  const env = loadEnv();
  return {
    sonarqubeToken: env.SONAR_TOKEN,
    projectKey: env.SONAR_PROJECT_KEY || "aarya749l_nightwatch-crew",
    branch: env.SONAR_BRANCH || "main",
  };
}

/** Get the cycle interval in minutes from environment */
export function getCycleIntervalMinutes(): number {
  const env = loadEnv();
  const interval = env.CYCLE_INTERVAL_MINUTES;
  return interval ? Number.Number.parseInt(interval, 10) : 30;
}

/** Verify that the configuration is valid and return any issues */
export function validateConfig(): { valid: boolean; issues: string[] } {
  const issues: string[] = [];
  const env = loadEnv();

  if (!env.SONAR_TOKEN && process.env.SONAR_TOKEN == null) {
    issues.push("SONAR_TOKEN not set in .env (optional for public repos)");
  }

  if (!env.SONAR_PROJECT_KEY) {
    issues.push("SONAR_PROJECT_KEY not set in .env");
  }

  const interval = getCycleIntervalMinutes();
  if (interval < 1 || interval > 60) {
    issues.push(`CYCLE_INTERVAL_MINUTES (${interval}) should be between 1 and 60`);
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}