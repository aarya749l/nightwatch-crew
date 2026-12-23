/**
 * Unit tests for agent modules.
 */

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { join } from "node:path";
import { writeFileSync, unlinkSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { runHygieneCheck } from "../agents/hygieneAgent";
import { runFullTriage } from "../agents/TriageAgent";
import { runVerification } from "../agents/verificationAgent";
import { checkSonarHealth } from "../agents/sonarWatcher";

describe("agents", () => {
  describe("hygieneAgent", () => {
    it("should return a valid hygiene report", async () => {
      const report = await runHygieneCheck();
      
      expect(typeof report.overallHealthScore).toBe("number");
      expect(report.overallHealthScore).toBeGreaterThanOrEqual(0);
      expect(report.overallHealthScore).toBeLessThanOrEqual(100);
      expect(typeof report.todoCount).toBe("number");
      expect(typeof report.FIXMECount).toBe("number");
      expect(typeof report.envIgnored).toBe("boolean");
      expect(typeof report.licenseExists).toBe("boolean");
      expect(typeof report.totalTSFiles).toBe("number");
      expect(typeof report.totalJSFiles).toBe("number");
      expect(typeof report.dependencyCount).toBe("number");
    });
  });

  describe("TriageAgent", () => {
    it("should return triage items with correct structure", async () => {
      const result = await runFullTriage();
      
      expect(typeof result.totalItems).toBe("number");
      expect(typeof result.criticalCount).toBe("number");
      expect(typeof result.highCount).toBe("number");
      expect(typeof result.mediumCount).toBe("number");
      expect(typeof result.lowCount).toBe("number");
      expect(Array.isArray(result.triageItems)).toBe(true);
    });

    it("should have valid severity levels for triage items", async () => {
      const result = await runFullTriage();
      
      for (const item of result.triageItems) {
        expect(["CRITICAL", "HIGH", "MEDIUM", "LOW"]).toContain(item.severity);
        expect(typeof item.title).toBe("string");
        expect(typeof item.component).toBe("string");
        expect(typeof item.description).toBe("string");
        // TriageItem doesn't have line and rule, so check id and category
        expect(typeof item.id).toBe("string");
        expect(typeof item.category).toBe("string");
        expect(typeof item.fixGuidance).toBe("string");
      }
    });
  });

  describe("verificationAgent", () => {
    it("should return verification result", async () => {
      const result = runVerification();
      
      expect(typeof result.type).toBe("string");
      expect(typeof result.passed).toBe("boolean");
      expect(typeof result.durationMs).toBe("number");
      expect(typeof result.details).toBe("string");
    }, 30000); // 30 second timeout for typecheck
  });

  describe("sonarWatcher", () => {
    it("should return a SonarReport structure", async () => {
      // This will try to call SonarCloud API, but should handle errors gracefully
      const report = await checkSonarHealth({ forceToken: true });
      
      expect(typeof report.projectKey).toBe("string");
      expect(["PASS", "FAIL", "ERROR"]).toContain(report.qualityGateStatus);
      expect(typeof report.openIssues).toBe("number");
      expect(typeof report.criticalIssues).toBe("number");
      expect(typeof report.recentAnalysis).toBe("string");
    });
  });
});