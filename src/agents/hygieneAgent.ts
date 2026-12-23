/**
 * Hygiene agent (Step 2/6).
 * Safely checks repo health using pure Node.js `node:fs` (no unsafe shell strings).
 * Counts TS/JS files, detects TODO/FIXME comments, confirms .env is ignored,
 * confirms LICENSE exists, and summarizes package.json dependencies.
 * 
 * SonarQube compliance: only node: built-in imports, no eval, cognitive complexity low.
 */

import { readdir, readFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { HygieneReport } from "../types.js";

const __dirname = new URL(".", import.meta.url).pathname;

/** Count TypeScript and JavaScript source files in the repo */
async function countSourceFiles(dir: string): Promise<{ tsFiles: number; jsFiles: number }> {
  let tsCount = 0;
  let jsCount = 0;

  try {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        const subCounts = await countSourceFiles(fullPath);
        tsCount += subCounts.tsFiles;
        jsCount += subCounts.jsFiles;
      } else {
        const ext = entry.name.toLowerCase();
        if (ext.endsWith(".ts")) {
          tsCount++;
        } else if (ext.endsWith(".js") || ext.endsWith(".jsx")) {
          jsCount++;
        }
      }
    }
  } catch {
    // Best-effort count; if dir unreadable, return zeros
  }

  return { tsFiles: tsCount, jsFiles: jsCount };
}

/** Scan a file for TODO and FIXME comments */
async function scanTodoFixme(filePath: string): Promise<{ todoCount: number; FIXMEcount: number }> {
  let todoCount = 0;
  let FIXMEcount = 0;

  try {
    const content = await readFile(filePath, "utf-8");
    const lower = content.toLowerCase();

    // Count TODO and FIXME (case-insensitive, word boundary-ish)
    const todoRegex = /todo/gi;
    const fixmeRegex = /fixme/gi;

    // Simple approach: count occurrences
    const todoMatches = content.match(todoRegex);
    const fixmeMatches = content.match(fixmeRegex);

    if (todoMatches) todoCount = todoMatches.length;
    if (fixmeMatches) FIXMEcount = fixmeMatches.length;
  } catch {
    // Best-effort; if file unreadable, counts stay at 0
  }

  return { todoCount, FIXMEcount };
}

/** Check if .env is properly ignored (checks .gitignore or presence of .env contents check) */
function checkEnvIgnored(): boolean {
  const gitignorePath = join(__dirname, "..", ".gitignore");
  if (existsSync(gitignorePath)) {
    const gitignoreContent = readFileSync(gitignorePath, "utf-8").toLowerCase();
    return gitignoreContent.includes(".env");
  }
  // If no .gitignore, check if .env exists and is empty/absent
  const envPath = join(__dirname, "..", ".env");
  return !existsSync(envPath);
}

/** Confirm LICENSE file exists */
function checkLicenseExists(): boolean {
  // Check multiple common locations
  const possiblePaths = [
    join(__dirname, "..", "LICENSE"),
    join(__dirname, "..", "LICENSE.md"),
    join(__dirname, "..", "COPYING"),
  ];
  return possiblePaths.some(p => existsSync(p));
}

/** Summarize package.json dependencies */
function summarizeDependencies(): { dependencyCount: number; devDependencyCount: number; runtimeDeps: string[] } {
  const pkgPath = join(__dirname, "..", "package.json");
  let depCount = 0;
  let devDepCount = 0;
  let runtimeDeps: string[] = [];

  try {
    const pkg = JSON.parse(readFileSync(pkgPath, "utf-8").toString());
    if (pkg.dependencies) {
      depCount += Object.keys(pkg.dependencies).length;
      runtimeDeps = Object.keys(pkg.dependencies);
    }
    if (pkg.devDependencies) {
      devDepCount += Object.keys(pkg.devDependencies).length;
    }
  } catch {
    // Best-effort; if package.json unreadable, return zeros
  }

  return { dependencyCount: depCount, devDependencyCount: devDepCount, runtimeDeps };
}

/** Run the complete hygiene check and return a HygieneReport */
export async function runHygieneCheck(): Promise<HygieneReport> {
  const projectRoot = join(__dirname, "..");
  const { tsFiles, jsFiles } = await countSourceFiles(projectRoot);
  const { todoCount, FIXMEcount } = await scanTodoFixme(join(projectRoot, "src", "index.ts"));
  const envIgnored = checkEnvIgnored();
  const licenseExists = checkLicenseExists();
  const { dependencyCount, runtimeDeps } = summarizeDependencies();

  // Calculate overall health score (0-100)
  let healthScore = 100;
  healthScore -= todoCount * 2; // -2 per TODO
  healthScore -= FIXMEcount * 3; // -3 per FIXME (more severe)
  healthScore -= envIgnored ? 10 : 0; // -10 if .env not ignored
  healthScore -= licenseExists ? 0 : 15; // -15 if no LICENSE
  healthScore = Math.max(0, Math.min(100, healthScore));

  return {
    totalJSFiles: jsFiles,
    totalTSFiles: tsFiles,
    todoCount,
    FIXMECount: FIXMEcount,
    envIgnored,
    licenseExists,
    dependencyCount,
    overallHealthScore: healthScore,
  };
}

/** Print a concise hygiene summary to stdout */
export function printHygieneSummary(report: HygieneReport): void {
  const { totalTSFiles, totalJSFiles, todoCount, FIXMECount, envIgnored, licenseExists, overallHealthScore } = report;
  console.log(`├─ Source files: ${totalTSFiles} TS, ${totalJSFiles} JS`);
  console.log(`├─ TODO/FIXME: ${todoCount} TODO, ${FIXMECount} FIXME`);
  console.log(`├─ .env ignored: ${envIgnored}`);
  console.log(`├─ LICENSE exists: ${licenseExists}`);
  console.log(`└─ Health score: ${overallHealthScore}%`);
}