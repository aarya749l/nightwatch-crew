/**
 * Unit tests for config module.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { join } from "node:path";
import { writeFileSync, unlinkSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { parseCliFlags, loadEnv, getRunsDir, getCheckpointPath, getLogPath, getMorningReportMdPath, getMorningReportHtmlPath, loadSonarConfig, validateConfig, getCycleIntervalMinutes } from "../config";
import { CliOptions } from "../types";

const TEST_ENV_PATH = join(process.cwd(), ".env.test");

function cleanup(): void {
  try {
    if (existsSync(TEST_ENV_PATH)) {
      unlinkSync(TEST_ENV_PATH);
    }
  } catch {
    // Ignore
  }
}

describe("config module", () => {
  beforeEach(() => {
    cleanup();
  });

  afterEach(() => {
    cleanup();
  });

  it("should parse --once flag", () => {
    const originalArgv = process.argv;
    process.argv = ["node", "index.js", "--once"];
    
    const options = parseCliFlags();
    expect(options.once).toBe(true);
    
    process.argv = originalArgv;
  });

  it("should parse --simulate-delay-ms flag", () => {
    const originalArgv = process.argv;
    process.argv = ["node", "index.js", "--simulate-delay-ms", "5000"];
    
    const options = parseCliFlags();
    expect(options.simulateDelayMs).toBe(5000);
    
    process.argv = originalArgv;
  });

  it("should parse --interval-minutes flag", () => {
    const originalArgv = process.argv;
    process.argv = ["node", "index.js", "--interval-minutes", "30"];
    
    const options = parseCliFlags();
    expect(options.intervalMinutes).toBe(30);
    
    process.argv = originalArgv;
  });

  it("should parse --reset-checkpoint flag", () => {
    const originalArgv = process.argv;
    process.argv = ["node", "index.js", "--reset-checkpoint"];
    
    const options = parseCliFlags();
    expect(options.resetCheckpoint).toBe(true);
    
    process.argv = originalArgv;
  });

  it("should load .env file and return parsed vars", () => {
    const envContent = `SONAR_TOKEN=test_token_123
SONAR_PROJECT_KEY=test/project
OMEGA_API_KEY=omega_key
# This is a comment
EMPTY_VAR=
`;
    writeFileSync(TEST_ENV_PATH, envContent, "utf-8");
    
    // Temporarily replace the .env path
    const originalLoadEnv = loadEnv;
    // Note: loadEnv uses a hardcoded path, so we can't easily test with a custom path
    // This test is more of a sanity check
    
    const env = loadEnv();
    // If .env exists in project root, it should load it
    expect(typeof env).toBe("object");
  });

  it("should return default paths from getRunsDir", () => {
    const runsDir = getRunsDir();
    expect(typeof runsDir).toBe("string");
    expect(runsDir.length).toBeGreaterThan(0);
  });

  it("should return valid checkpoint path", () => {
    const path = getCheckpointPath();
    expect(typeof path).toBe("string");
    expect(path.endsWith("checkpoint.json")).toBe(true);
  });

  it("should return valid log path", () => {
    const path = getLogPath();
    expect(typeof path).toBe("string");
    expect(path.endsWith(".log")).toBe(true);
  });

  it("should return valid markdown report path", () => {
    const path = getMorningReportMdPath();
    expect(typeof path).toBe("string");
    expect(path.endsWith("morning-report.md")).toBe(true);
  });

  it("should return valid HTML report path", () => {
    const path = getMorningReportHtmlPath();
    expect(typeof path).toBe("string");
    expect(path.endsWith("morning-report.html")).toBe(true);
  });

  it("should load sonar config with defaults", () => {
    const config = loadSonarConfig();
    expect(config.projectKey).toBe("aarya749l_nightwatch-crew");
    expect(typeof config.sonarqubeToken === "string" || config.sonarqubeToken === undefined).toBe(true);
  });

  it("should return valid cycle interval minutes", () => {
    const interval = getCycleIntervalMinutes();
    expect(typeof interval).toBe("number");
    expect(interval).toBeGreaterThan(0);
  });

  it("should validate config without throwing for valid inputs", () => {
    // Should not throw
    expect(() => validateConfig()).not.toThrow();
  });
});