/**
 * SonarQube Cloud REST API watcher (Step 1/6).
 *
 * Queries:
 *   - GET https://sonarcloud.io/api/qualitygates/project_status?projectKey=<key>
 *   - GET https://sonarcloud.io/api/issues/search?componentKeys=<key>&resolved=false&ps=20
 *
 * Uses SONAR_TOKEN via Authorization Bearer header if present; public repos
 * also work for read endpoints without a token (anonymous read access).
 */

import { loadEnv } from "../config.js";
import type { SonarReport } from "../types.js";

const API_TIMEOUT_MS = 15_000;
const ISSUES_PAGE_SIZE = 20;

interface SonarApiIssue {
  key: string;
  severity?: string;
  status?: string;
  message?: string;
  title?: string;
  component?: string | { name?: string };
}

interface SonarMeasure {
  metric: string;
  value?: number | string;
}

interface SonarProjectStatusResponse {
  projectStatus?: {
    status?: string;
  };
  qualityGate?: {
    status?: string;
  };
  component?: {
    measures?: SonarMeasure[];
  };
}

interface SonarIssuesResponse {
  total?: number;
  issues?: SonarApiIssue[];
}

function buildHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    "User-Agent": "NightWatch-Crew/1.0",
    Accept: "application/json",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function fetchJsonWithTimeout<T>(url: string, token?: string): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    return await fetch(url, {
      signal: controller.signal,
      headers: buildHeaders(token),
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

/** Fetches the quality gate status from SonarCloud */
export async function fetchQualityGateStatus(
  projectKey: string,
  token?: string
): Promise<{ qualityGate: string; openIssues: number }> {
  try {
    const baseUrl = "https://sonarcloud.io/api/qualitygates/project_status";
    const params = new URLSearchParams({ projectKey });
    const url = `${baseUrl}?${params.toString()}`;

    const response = await fetchJsonWithTimeout<SonarProjectStatusResponse>(url, token);

    if (!response.ok) {
      if (token) {
        return fetchQualityGateStatus(projectKey, undefined);
      }
      throw new Error(`SonarCloud API responded ${response.status}`);
    }

    const data = (await response.json()) as SonarProjectStatusResponse;
    const rawStatus = data.projectStatus?.status ?? data.qualityGate?.status;

    if (rawStatus) {
      const measure = data.component?.measures?.find((m) => m.metric === "open_issues");
      const openIssues = Number(measure?.value ?? 0) || 0;
      return { qualityGate: rawStatus, openIssues };
    }

    throw new Error("No projectStatus or qualityGate in SonarCloud response");
  } catch (error) {
    console.error(`[sonarWatcher] Error fetching quality gate: ${error}`);
    return { qualityGate: "ERROR", openIssues: 0 };
  }
}

/** Fetches unresolved issues from SonarCloud */
export async function fetchUnresolvedIssues(
  projectKey: string,
  token?: string
): Promise<Array<{ key: string; severity: string; status: string; title: string }>> {
  try {
    const baseUrl = "https://sonarcloud.io/api/issues/search";
    const params = new URLSearchParams({
      componentKeys: projectKey,
      resolved: "false",
      ps: ISSUES_PAGE_SIZE.toString(),
    });
    const url = `${baseUrl}?${params.toString()}`;

    const response = await fetchJsonWithTimeout<SonarIssuesResponse>(url, token);

    if (!response.ok) {
      if (token) {
        return fetchUnresolvedIssues(projectKey, undefined);
      }
      throw new Error(`SonarCloud issues API responded ${response.status}`);
    }

    const data = (await response.json()) as SonarIssuesResponse;

    if (Array.isArray(data.issues)) {
      return data.issues.map((issue) => {
        const componentName =
          typeof issue.component === "string"
            ? issue.component
            : issue.component?.name;
        return {
          key: issue.key,
          severity: issue.severity || "INFO",
          status: issue.status || "UNRESOLVED",
          title: issue.message || issue.title || componentName || "Unknown issue",
        };
      });
    }

    return [];
  } catch (error) {
    console.error(`[sonarWatcher] Error fetching unresolved issues: ${error}`);
    return [];
  }
}

/** Run both SonarCloud checks and return a combined SonarReport */
export async function checkSonarHealth(
  _options?: { forceToken?: boolean }
): Promise<SonarReport> {
  const env = loadEnv();
  const token = env.SONAR_TOKEN || undefined;
  const projectKey = env.SONAR_PROJECT_KEY || "aarya749l_nightwatch-crew";

  let qualityGate = "ERROR";
  let openIssues = 0;
  let blockedIssues = 0;
  let criticalIssues = 0;

  try {
    const { qualityGate: qg, openIssues: oi } = await fetchQualityGateStatus(projectKey, token);
    qualityGate = qg;
    openIssues = oi;

    const issues = await fetchUnresolvedIssues(projectKey, token);
    if (openIssues === 0 && issues.length > 0) {
      openIssues = issues.length;
    }
    criticalIssues = issues.filter(
      (i) => i.severity === "CRITICAL" || i.severity === "BLOCKER"
    ).length;
    blockedIssues = issues.filter((i) => i.status === "BLOCKED").length;
  } catch (error) {
    console.error(`[sonarWatcher] SonarCloud error: ${error}`);
  }

  let qualityGateStatus: "PASS" | "FAIL" | "ERROR";
  if (qualityGate === "OK") {
    qualityGateStatus = "PASS";
  } else if (qualityGate === "ERROR" || qualityGate === "NONE") {
    qualityGateStatus = "ERROR";
  } else {
    qualityGateStatus = "FAIL";
  }

  return {
    projectKey,
    qualityGateStatus,
    openIssues,
    blockedIssues,
    criticalIssues,
    recentAnalysis: new Date().toISOString(),
  };
}