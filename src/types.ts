/**
 * Type definitions for the NightWatch crew application.
 * Strict TypeScript types for SonarQube compliance, Omega integration,
 * checkpoint persistence, and the 6-step nightwatch pipeline.
 */

/** Represents the current state of a checkpoint cycle */
export interface CheckpointState {
  currentCycle: number;
  completedSteps: number[];
  nextStep: number; // 1-6
  startedAt: string; // ISO-8601
  lastUpdatedAt: string; // ISO-8601
  resumeCount: number;
  stepData: Map<number, any>;
  history: CycleRecord[];
}

/** Result of a single step execution */
export interface StepResult {
  step: number;
  status: "success" | "failed" | "skipped";
  message: string;
  durationMs: number;
  timestamp: string;
}

/** SonarQube quality gate report */
export interface SonarReport {
  projectKey: string;
  qualityGateStatus: "PASS" | "FAIL" | "ERROR";
  openIssues: number;
  blockedIssues: number;
  criticalIssues: number;
  recentAnalysis: string; // ISO-8601 timestamp
}

/** Hygiene report from the hygiene agent */
export interface HygieneReport {
  totalJSFiles: number;
  totalTSFiles: number;
  todoCount: number;
  FIXMECount: number;
  envIgnored: boolean;
  licenseExists: boolean;
  dependencyCount: number;
  overallHealthScore: number; // 0-100
}

/** A triage item with priority and fix guidance */
export interface TriageItem {
  id: string;
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  category: "sonar" | "hygiene" | "code";
  title: string;
  description: string;
  fixGuidance: string;
  component: string;
}

/** Verification result from the verification agent */
export interface VerificationResult {
  type: "typescript" | "lint" | "test" | "custom";
  passed: boolean;
  durationMs: number;
  details: string;
}

/** A completed cycle record for history */
export interface CycleRecord {
  cycle: number;
  completedAt: string; // ISO-8601
  steps: StepResult[];
  sonarStatus: SonarReport;
  hygieneStatus: HygieneReport;
  triageSummary: {
    critical: number;
    high: number;
    medium: number;
    low: number;
  };
  totalDurationMs: number;
}

/** CLI options parsed from command line */
export interface CliOptions {
  once: boolean;
  simulateDelayMs?: number;
  intervalMinutes?: number;
  resetCheckpoint: boolean;
}

// Export constants to make this a valid ES module with runtime exports
export const TriageSeverity = ["CRITICAL", "HIGH", "MEDIUM", "LOW"] as const;
export const StepStatus = ["success", "failed", "skipped"] as const;
export const MAX_STEPS = 6 as const;