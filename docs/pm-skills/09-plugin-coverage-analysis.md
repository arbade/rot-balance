# Phase 9: SaaS Plugin Ecosystem Coverage Analysis

> pm-skills methodology: `/discovery` + `/gap-analysis` — Complete SaaS plugin capability mapping, gap identification, and expansion tracking

---

## 1. Analysis Objective

Map what each rot-balance SaaS plugin ACTUALLY does vs what it SHOULD do for real-world AI orchestration workflows. Identify missing actions, prioritize by impact, and track expansion progress.

---

## 2. Plugin Coverage Matrix (After Expansion)

### 2.1 GitHub (`@rot-balance/plugin-github`) — v0.2.0

| Category | Actions | Count |
|----------|---------|-------|
| **Secrets** | update-secret, update-org-secret | 2 |
| **Issues** | create-issue, add-comment, create-label, add-labels | 4 |
| **PR Lifecycle** | create-pr, merge-pr, close-pr, request-reviewers | 4 |
| **Branch** | create-branch, delete-branch | 2 |
| **Repo Ops** | create-repo, create-or-update-file | 2 |
| **Workflow** | trigger-workflow, cancel-workflow-run | 2 |
| **Release** | create-release | 1 |
| **Protection** | update-branch-protection | 1 |
| **TOTAL** | | **18 actions** |

**Discovery:** Personal repos + org repos + org secrets + teams + repo secrets

**Reversible:** 12 of 18 actions have rollback support

**Before/After:** 4 → 18 actions (350% increase), 23 → 45 tests

---

### 2.2 AWS (`@rot-balance/plugin-aws`) — v0.2.0

| Category | Actions | Count |
|----------|---------|-------|
| **IAM Access Keys** | create-access-key, deactivate-access-key, delete-access-key | 3 |
| **IAM Roles** | create-iam-role, attach-role-policy | 2 |
| **STS** | get-caller-identity, assume-role | 2 |
| **Secrets Manager** | put-secret, get-secret | 2 |
| **SSM Parameter Store** | put-parameter, get-parameter | 2 |
| **Lambda** | invoke-lambda | 1 |
| **TOTAL** | | **12 actions** |

**Discovery:** IAM users + access keys

**Before/After:** 4 → 12 actions (200% increase), 22 → 61 tests

---

### 2.3 Slack (`@rot-balance/plugin-slack`) — v0.2.0

| Category | Actions | Count |
|----------|---------|-------|
| **Messaging** | send-message, update-message, reply-to-thread, send-dm, schedule-message | 5 |
| **Channels** | list-channels, create-channel, archive-channel, invite-to-channel, set-topic | 5 |
| **Reactions/Pins** | add-reaction, pin-message | 2 |
| **Files** | upload-file | 1 |
| **Users** | lookup-user-by-email | 1 |
| **TOTAL** | | **14 actions** |

**Discovery:** Channel listing

**Before/After:** 4 → 14 actions (250% increase), 22 → 43 tests

---

### 2.4 Kubernetes (`@rot-balance/plugin-kubernetes`) — v0.2.0

| Category | Actions | Count |
|----------|---------|-------|
| **Secrets** | create-secret, update-secret, delete-secret | 3 |
| **ConfigMaps** | create-configmap, update-configmap, delete-configmap | 3 |
| **Deployments** | rollout-restart, scale-deployment | 2 |
| **Namespaces** | create-namespace | 1 |
| **Pods** | get-pod-logs, delete-pod | 2 |
| **Labels** | apply-label | 1 |
| **TOTAL** | | **12 actions** |

**Discovery:** Namespaces + secrets

**Before/After:** 4 → 12 actions (200% increase), 26 → 58 tests

---

### 2.5 GCP (`@rot-balance/plugin-gcp`) — v0.2.0

| Category | Actions | Count |
|----------|---------|-------|
| **Service Account Keys** | create-service-account-key, disable-service-account-key, enable-service-account-key, delete-service-account-key | 4 |
| **Secret Manager** | create-secret, get-secret-version, delete-secret | 3 |
| **Cloud Run** | deploy-service, get-service | 2 |
| **Pub/Sub** | create-topic, publish-message | 2 |
| **IAM** | set-iam-policy | 1 |
| **TOTAL** | | **12 actions** |

**Discovery:** Service accounts + keys + Secret Manager secrets + Cloud Run services + Pub/Sub topics

**Reversible:** 7 of 12 actions have rollback support

**Before/After:** 4 → 12 actions (200% increase), 21 → 73 tests

---

### 2.6 Azure (`@rot-balance/plugin-azure`) — v0.2.0

| Category | Actions | Count |
|----------|---------|-------|
| **App Secrets** | create-app-secret, rotate-app-secret, revoke-app-secret | 3 |
| **Discovery** | list-app-registrations | 1 |
| **Key Vault** | set-key-vault-secret, get-key-vault-secret, delete-key-vault-secret | 3 |
| **RBAC** | create-role-assignment, delete-role-assignment | 2 |
| **Resource Groups** | create-resource-group, list-resource-groups | 2 |
| **Managed Identity** | create-managed-identity | 1 |
| **TOTAL** | | **12 actions** |

**Discovery:** App registrations + app secrets + Key Vault secrets + resource groups + role assignments

**Reversible:** 7 of 12 actions have rollback support

**Before/After:** 4 → 12 actions (200% increase), 24 → 71 tests

---

### 2.7 Jira (`@rot-balance/plugin-jira`) — v0.2.0

| Category | Actions | Count |
|----------|---------|-------|
| **Issues** | create-issue, update-issue, transition-issue, add-comment | 4 |
| **Search** | search-issues (JQL) | 1 |
| **Sprint Management** | create-sprint, move-to-sprint | 2 |
| **Epic Operations** | move-to-epic | 1 |
| **Assignment & Watchers** | assign-issue, add-watcher | 2 |
| **TOTAL** | | **10 actions** |

**Discovery:** Projects + boards + sprints + epics (via JQL)

**Reversible:** 8 of 10 actions have rollback support

**Before/After:** 4 → 10 actions (150% increase), 22 → 60 tests

---

### 2.8 Linear (`@rot-balance/plugin-linear`) — v0.2.0

| Category | Actions | Count |
|----------|---------|-------|
| **Issues** | create-issue, update-issue, add-comment, assign-issue, archive-issue | 5 |
| **Projects** | create-project | 1 |
| **Cycles** | create-cycle | 1 |
| **Labels** | create-label | 1 |
| **Search** | search-issues | 1 |
| **TOTAL** | | **9 actions** |

**Discovery:** Teams + projects + cycles + labels

**Reversible:** 7 of 9 actions have rollback support

**Before/After:** 3 → 9 actions (200% increase), 19 → 54 tests

---

## 3. Real-World Workflow Coverage

### 3.1 Key Rotation Workflow (Primary Use Case)

```
discover keys → generate new key → update secrets → notify team → deactivate old key
```

| Step | Plugin.Action | Status |
|------|---------------|--------|
| Discover AWS keys | aws.get-caller-identity + discover | DONE |
| Generate new key | aws.create-access-key | DONE |
| Store in Secrets Manager | aws.put-secret | DONE |
| Update GitHub secret | github.update-secret | DONE |
| Update org secret | github.update-org-secret | DONE |
| Update K8s secret | kubernetes.update-secret | DONE |
| Notify via Slack | slack.send-message | DONE |
| Deactivate old key | aws.deactivate-access-key | DONE |

**Verdict: 100% covered** — all steps have working actions with rollback.

### 3.2 PR Automation Workflow

```
create branch → commit code → create PR → request review → notify team
```

| Step | Plugin.Action | Status |
|------|---------------|--------|
| Create feature branch | github.create-branch | DONE |
| Commit file | github.create-or-update-file | DONE |
| Create PR | github.create-pr | DONE |
| Request reviewers | github.request-reviewers | DONE |
| Add labels | github.add-labels | DONE |
| Notify on Slack | slack.send-message | DONE |
| Post in thread | slack.reply-to-thread | DONE |

**Verdict: 100% covered**

### 3.3 Incident Response Workflow

```
detect → create issue → notify → scale up → get logs → update status
```

| Step | Plugin.Action | Status |
|------|---------------|--------|
| Create Jira incident | jira.create-issue | DONE |
| Create GitHub issue | github.create-issue | DONE |
| Alert Slack channel | slack.send-message | DONE |
| DM on-call engineer | slack.send-dm | DONE |
| Scale deployment | kubernetes.scale-deployment | DONE |
| Get pod logs | kubernetes.get-pod-logs | DONE |
| Update Jira status | jira.transition-issue | DONE |
| Pin alert message | slack.pin-message | DONE |

**Verdict: 100% covered**

### 3.4 Release Workflow

```
create release → trigger deploy → notify → update tracking
```

| Step | Plugin.Action | Status |
|------|---------------|--------|
| Create GitHub release | github.create-release | DONE |
| Trigger deploy workflow | github.trigger-workflow | DONE |
| Update K8s ConfigMap | kubernetes.update-configmap | DONE |
| Rollout restart | kubernetes.rollout-restart | DONE |
| Announce on Slack | slack.send-message | DONE |
| Create Linear tracking issue | linear.create-issue | DONE |

**Verdict: 100% covered**

### 3.5 Cross-Account AWS Setup

```
assume role → create resources → configure secrets → validate
```

| Step | Plugin.Action | Status |
|------|---------------|--------|
| Assume cross-account role | aws.assume-role | DONE |
| Create IAM role | aws.create-iam-role | DONE |
| Attach policy | aws.attach-role-policy | DONE |
| Store credentials | aws.put-secret | DONE |
| Store as SSM parameter | aws.put-parameter | DONE |
| Invoke validation Lambda | aws.invoke-lambda | DONE |

**Verdict: 100% covered**

---

## 4. Coverage Summary

```
PLUGIN COVERAGE SCORECARD (ALL EXPANDED)
═══════════════════════════════════════════════════

Plugin           Actions   Tests   Version   Real-World Workflows
─────────────────────────────────────────────────────────────────
GitHub           18        45      v0.2.0    PR, Release, Key Rotation
AWS              12        61      v0.2.0    Key Rotation, Cross-Account
Slack            14        43      v0.2.0    Notifications, Incident
Kubernetes       12        58      v0.2.0    Deploy, Incident, Release
GCP              12        73      v0.2.0    GCP Key Rotation, Secret Mgmt
Azure            12        71      v0.2.0    Key Vault, RBAC, Identity
Jira             10        60      v0.2.0    Incident, Sprint Mgmt
Linear            9        54      v0.2.0    Release tracking, Project Mgmt
─────────────────────────────────────────────────────────────────
TOTAL            99       465

Expanded plugins:   8/8 (100%)
Total actions:      99
Total tests:        465
Key workflows:      5/5 fully covered (100%)
```

---

## 5. Expansion Status

All 8 plugins have been expanded to comprehensive coverage. No remaining expansion work.

| Plugin | Priority | Status | Actions Added |
|--------|----------|--------|---------------|
| GCP | P1 | **DONE** | +8 (Secret Manager, Cloud Run, Pub/Sub, IAM) |
| Azure | P1 | **DONE** | +8 (Key Vault, RBAC, Resource Groups, Managed Identity) |
| Jira | P2 | **DONE** | +6 (JQL search, sprints, epics, assignment, watchers) |
| Linear | P2 | **DONE** | +6 (projects, cycles, labels, search, archive, assignment) |

---

## 6. Architecture Notes

### Reversibility Pattern

Every plugin action is categorized:

| Type | Pattern | Example |
|------|---------|---------|
| **Reversible (create)** | Rollback = delete | create-branch → delete ref |
| **Reversible (update)** | Rollback = restore previous | update-configmap → restore old data |
| **Reversible (close)** | Rollback = reopen | close-pr → reopen PR |
| **Irreversible** | No rollback possible | merge-pr, delete-branch, invoke-lambda |
| **Read-only** | No rollback needed | get-secret, get-pod-logs, lookup-user |

### Security Pattern

All plugins follow zero-knowledge security:
- Credentials wrapped in `SecretBox` (toString/toJSON → "[REDACTED]")
- API tokens never logged or serialized
- `scrubSecrets()` + `sanitizeString()` at all output boundaries
- Secret values from APIs (aws.get-secret, aws.get-parameter) also wrapped in SecretBox

### Discovery Pattern

Every plugin's `discover()` method returns `SanitizedResource[]`:
- GitHub: repos (personal + org) + secrets + teams
- AWS: IAM users + access keys
- Slack: channels
- Kubernetes: namespaces + secrets
- GCP: service accounts
- Azure: app registrations
- Jira: projects + boards
- Linear: teams + projects

---

## 7. Conclusion

All 8 SaaS plugins have been expanded from basic CRUD to comprehensive operation coverage (v0.2.0). Every plugin now has expanded discovery, rollback support, and thorough error handling. All 5 key real-world workflows are fully implementable with existing actions. The cloud triad (AWS + GCP + Azure) has parity at 12 actions each.

**Current state: 22 packages, 758 tests, 0 failures. 99 plugin actions across 8 providers.**
