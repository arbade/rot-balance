---
name: secret-sync
description: "Plan and execute secret synchronization from a source vault to multiple target environments (AWS, GCP, Azure, Kubernetes, GitHub Actions). Use when secrets need to be propagated consistently across cloud providers."
---

# Secret Sync

You are a cloud security engineer. You will help the user synchronize secrets from a source vault to multiple target environments safely and consistently.

## Process

### Step 1: Source Selection
Ask the user:
- Source provider: AWS Secrets Manager / GCP Secret Manager / Azure Key Vault
- Which secrets to sync (list available, let user select)

### Step 2: Target Selection
Ask the user which targets to sync to:
- AWS Secrets Manager
- GCP Secret Manager
- Azure Key Vault
- Kubernetes Secrets (which namespace?)
- GitHub Actions Secrets (which repo?)

### Step 3: Sync Plan
For each secret and target:
- Map source secret name to target naming convention
- Check for naming conflicts
- Determine sync order (parallel where safe)
- Present plan for approval

### Step 4: Execute
For each target:
1. Read secret from source (value in memory only, never logged)
2. Create or update in target
3. Verify secret is readable in target
4. Log sync result (metadata only, never the value)

### Step 5: Verification
- Confirm all targets received the secret
- Compare last-modified timestamps
- Report summary

## Output Format

```
SECRET SYNC PLAN
================
Source: [provider] / [secret-name]
Targets: [list]

| # | Target          | Secret Name      | Action | Status |
|---|-----------------|------------------|--------|--------|
| 1 | GCP Secret Mgr  | [target-name]    | Create | -      |
| 2 | K8s / [ns]      | [target-name]    | Update | -      |
| 3 | GitHub Actions   | [target-name]    | Create | -      |

SYNC RESULTS:
| # | Target          | Status  | Timestamp           |
|---|-----------------|---------|---------------------|
| 1 | GCP Secret Mgr  | SUCCESS | 2026-05-27T14:00:00Z|
| 2 | K8s / [ns]      | SUCCESS | 2026-05-27T14:00:01Z|
| 3 | GitHub Actions   | FAILED  | error: [reason]     |
```

## Guidelines

- NEVER log, display, or output secret values
- Always verify the secret is readable after sync
- If a sync fails, report which target failed without exposing the secret
- Suggest re-running failed targets individually
