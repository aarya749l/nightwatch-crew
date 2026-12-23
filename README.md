# NightWatch Crew

[![SonarQube](https://sonarcloud.io/badge/project/aarya749l_nightwatch-crew)](https://sonarcloud.io/summary/new_code?id=aarya749l_nightwatch-crew)

## Overview

NightWatch is a 6-step automated crew workflow for nightly code quality assurance. It runs as an unattended overnight process with checkpoint/resume (pull-the-plug crash recovery) and morning report generation.

**6-Step Workflow:**
1. SonarQube quality gate check
2. Hygiene check (source file counting, TODO/FIXME scanning, .env validation, LICENSE check, dependency summary)
3. Triage agent (Omega model summarization)
4. Verification (TypeScript type-check)
5. Morning report generation (markdown + HTML)
6. Finalizer (record completed cycle, reset for next run)

## Key Features

- **Checkpoint/Resume**: Atomic checkpoint persistence with pull-the-plug crash recovery. Write a temp checkpoint with `nextStep=N` and resume from that step.
- **Unattended Overnight Run**: Can run for 6 steps with `--once` flag, or with `--interval-minutes` for scheduled execution.
- **SonarQube Integration**: Quality gate checking with graceful error handling (SonarCloud errors don't crash the loop).
- **Morning Reports**: Generates `runs/morning-report.md` and `runs/morning-report.html` after all 6 steps complete.
- **Type-Safe**: Full TypeScript compilation with ESM output, SonarQube-compliant code (no eval, no hardcoded secrets, only `node:` imports).

## Prerequisites

- Node.js >= 22.18.0 (this project uses v24.21.0)
- Git installed
- Omega CLI with `@future-agi/omega-*` packages installed

## Setup

```bash
# 1. Clone the repository
git clone <repo-url> nightwatch-crew
cd nightwatch-crew

# 2. Install dependencies
npm install

# 3. Configure environment
cp .env.example .env
# Edit .env with your SonarCloud token (optional for public repos)

# 4. Run the crew
npm start -- --once --reset-checkpoint
```

## Configuration

Edit `.env` file:

| Variable | Default | Description |
|---|---|---|
| `SONAR_TOKEN` | `(optional)` | SonarCloud API token |
| `SONAR_PROJECT_KEY` | `aarya749l_nightwatch-crew` | SonarCloud project key |
| `SONAR_BRANCH` | `main` | Default branch for quality gate |
| `RUNS_DIR` | `runs` | Directory for checkpoints and reports |
| `CYCLE_INTERVAL_MINUTES` | `30` | Seconds between cycle checks |

## CLI Flags

| Flag | Description |
|---|---|
| `--once` | Run a single pass through the workflow |
| `--reset-checkpoint` | Reset checkpoint to fresh state at start |
| `--simulate-delay-ms` | Milliseconds to pause between steps (for testing) |
| `--interval-minutes` | Interval between cycles (for scheduled runs) |

## Pull-the-Plug Crash Recovery

The system supports atomic checkpoint persistence with signal handling for graceful interruption:

```bash
# 1. Run normally to complete step 3
node dist/index.js --once --reset-checkpoint

# 2. Simulate crash by writing a temp checkpoint with nextStep=4
# (The orchestrator automatically picks up from saved nextStep)

# 3. Resume from step 4
node dist/index.js --once
# Output: "picked up again from step 4 of 6"
```

**Tested workflow:**
1. Run `node dist/index.js --once --reset-checkpoint` → completes steps 1-3
2. Write checkpoint with `nextStep: 4` via `runs/checkpoint.json`
3. Run `node dist/index.js --once` → picks up from step 4 of 6

## Overnight Run Preparation

For unattended overnight execution:

```bash
# Full 6-step run (will complete all steps if no errors)
npm start -- --once --reset-checkpoint

# Or with interval for scheduled execution
npm start -- --interval-minutes 30
```

The process will:
1. Persist checkpoint after each step (atomic write: `.tmp` → `renameSync`)
2. Handle SIGTERM/SIGINT/SIGHUP for graceful shutdown
3. Resume from the last completed step on restart
4. Generate morning report on complete all 6 steps

## Output Files

- `runs/checkpoint.json` - Persistent checkpoint with step state
- `runs/night-shift.log` - Combined stderr+stdout log
- `runs/morning-report.md` - Markdown morning report (generated on step 6 completion)
- `runs/morning-report.html` - HTML version of morning report
- `runs/sonar-report.json` - SonarCloud analysis data

## Development

```bash
# Compile TypeScript
npm run build

# Type-check
npm run typecheck

# Start dev mode
npm start

# Run tests
npm test
```

## Quality Gate

The project aims to pass the SonarQube `Sonar way` Quality Gate on the `main` branch. SonarCloud integration is configured with project key `aarya749l_nightwatch-crew`.

**SonarQube Badge:** See the top of this README.

## Git Workflow

```bash
git add .
git commit -m "descriptive commit message"
git push origin main
```