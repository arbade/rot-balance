# rot-balance BMAD-Style Transformation Plan

**Tarih:** 2026-05-27
**Versiyon:** 1.1
**Yazar:** Arda Bade + Claude

---

## 1. Mevcut Durum Analizi

### 1.1 rot-balance Bugunku Mimari

```
rot-balance/
├── packages/
│   ├── core/           # Orchestrator, StateMachine, RollbackEngine, AgentRuntime, WorkflowRunner
│   ├── cli/            # yargs CLI: init, discover, plan, apply, rollback, agent
│   │   └── src/
│   │       ├── agents/
│   │       │   ├── definitions.ts    ← 5 agent (PM, Architect, Security, DevOps, QA) HARDCODED
│   │       │   ├── templates.ts      ← 3 workflow template HARDCODED
│   │       │   └── loader.ts         ← config + ~/.rot-balance/agents.yaml merge
│   │       ├── commands/             ← init, discover, plan, apply, rollback, agent, status
│   │       └── templates/
│   │           ├── key-rotation.yaml ← step-based workflow (orchestrator-level)
│   │           └── secret-sync.yaml
│   ├── mcp-server/     # MCP tools: agent-run, agent-workflow
│   ├── ai-*/           # 12 AI engine adapters
│   └── plugin-*/       # 8 SaaS plugins (99 actions)
```

**Sorunlar:**
1. Agent ve workflow tanimlari TypeScript'te hardcoded — yeni agent eklemek = kod yaz + build
2. Kullanici deneyimi developer-odakli, PM/compliance officer kullanamaz
3. `rot-balance init` sadece config.yaml olusturuyor, agent/workflow ekosistemi kurmuyor
4. GDPR compliance ve key-rotation icin calisir agent/workflow yok
5. Claude Code entegrasyonu sadece MCP seviyesinde, slash command yok

### 1.2 BMAD Mimarisi (v6.0.0-alpha.10)

```
project-root/
├── .bmad/
│   ├── _cfg/                          # MANIFEST SISTEMI
│   │   ├── manifest.yaml              # installation metadata (version, modules, ides)
│   │   ├── agent-manifest.csv         # tum agentlarin kaydi (name, role, module, path)
│   │   ├── workflow-manifest.csv      # tum workflowlarin kaydi
│   │   ├── task-manifest.csv          # tum tasklarin kaydi
│   │   ├── tool-manifest.csv          # tum toollarin kaydi
│   │   ├── files-manifest.csv         # diger dosyalar
│   │   └── agents/                    # agent customization YAML'lari
│   │       └── *.customize.yaml
│   ├── core/                          # CORE MODULE
│   │   ├── config.yaml                # user_name, language, output_folder
│   │   ├── agents/
│   │   │   └── bmad-master.md         # master orchestrator agent (XML-in-Markdown)
│   │   ├── tasks/
│   │   │   ├── workflow.xml           # workflow execution engine
│   │   │   ├── advanced-elicitation.xml
│   │   │   └── index-docs.xml
│   │   └── tools/
│   │       └── shard-doc.xml
│   ├── bmm/                           # BMM MODULE (Method)
│   │   ├── config.yaml
│   │   ├── agents/                    # 9 agent: analyst, architect, dev, pm, sm, ...
│   │   │   └── *.md
│   │   └── workflows/
│   │       ├── 1-analysis/            # brainstorm, research, product-brief, domain-research
│   │       ├── 2-plan-workflows/      # prd, create-epics, create-ux-design, tech-spec
│   │       ├── 3-solutioning/         # architecture, implementation-readiness
│   │       └── 4-implementation/      # dev-story, code-review, sprint-planning, ...
│   └── bmb/                           # BMB MODULE (Builder)
│       ├── config.yaml
│       └── agents/workflows/          # module builder, workflow creator, ...
├── .claude/
│   └── commands/
│       └── bmad/
│           └── core/
│               ├── agents/bmad-master.md    # slash command: /bmad-master
│               ├── tasks/
│               │   ├── advanced-elicitation.md
│               │   └── index-docs.md
│               ├── tools/shard-doc.md
│               └── workflows/
│                   ├── party-mode.md
│                   └── brainstorming.md
```

**BMAD'in Gucu:**
1. **Manifest-driven discovery** — CSV manifestolar ile tum kaynaklari indeksler, runtime'da yukler
2. **Agent = Markdown dosyasi** — sifir build, agent ekle/cikar/duzenle aninda
3. **Module sistemi** — core + domain modulleri (bmm, bmb, custom)
4. **Claude Code slash commands** — `.claude/commands/` altinda MD dosyalari → aninda `/bmad-master` komutu
5. **Config-first** — `config.yaml` ile user_name, dil, output klasoru
6. **Workflow = YAML** — workflow.yaml + instructions.md + template.md
7. **Customization katmani** — `_cfg/agents/*.customize.yaml` ile override

---

## 2. Donusum Plani

### Faz 1: .rot-balance/ Dizin Yapisi + Manifest Sistemi

BMAD'in `.bmad/` yapisini temel alarak `.rot-balance/` dizin yapisi olusturulacak.

```
project-root/
├── .rot-balance/
│   ├── _cfg/
│   │   ├── manifest.yaml              # { version, installDate, modules: [core, security, compliance] }
│   │   ├── agent-manifest.csv         # name, displayName, role, module, path
│   │   ├── workflow-manifest.csv      # name, description, module, path, standalone
│   │   ├── check-manifest.csv         # GDPR check'lerin manifestosu
│   │   └── agents/
│   │       └── *.customize.yaml       # agent override'lari
│   ├── core/
│   │   ├── config.yaml                # user_name, org_name, language, output_folder, cloud_providers
│   │   └── agents/
│   │       └── rot-master.md          # master orchestrator (BMAD-master benzeri)
│   ├── security/                      # SECURITY MODULE
│   │   ├── config.yaml
│   │   ├── agents/
│   │   │   ├── key-guardian.md        # Key Rotation specialist agent
│   │   │   └── crypto-auditor.md      # Encryption & secret lifecycle auditor
│   │   └── workflows/
│   │       ├── rotate-keys/
│   │       │   ├── workflow.yaml
│   │       │   └── instructions.md
│   │       ├── secret-sync/
│   │       │   ├── workflow.yaml
│   │       │   └── instructions.md
│   │       └── security-audit/
│   │           ├── workflow.yaml
│   │           └── instructions.md
│   └── compliance/                    # COMPLIANCE MODULE
│       ├── config.yaml
│       ├── agents/
│       │   ├── gdpr-inspector.md      # GDPR Compliance Inspector agent
│       │   └── dpo-advisor.md         # Data Protection Officer advisor
│       ├── workflows/
│       │   ├── gdpr-full-audit/
│       │   │   ├── workflow.yaml
│       │   │   └── instructions.md
│       │   ├── gdpr-quick-check/
│       │   │   ├── workflow.yaml
│       │   │   └── instructions.md
│       │   └── compliance-report/
│       │       ├── workflow.yaml
│       │       └── instructions.md
│       ├── checks/                    # GDPR Check tanimlari
│       │   ├── data-inventory.yaml
│       │   ├── consent-management.yaml
│       │   ├── dsar-readiness.yaml
│       │   ├── breach-notification.yaml
│       │   ├── dpo-designation.yaml
│       │   ├── cross-border-transfer.yaml
│       │   ├── retention-policy.yaml
│       │   └── encryption-audit.yaml
│       ├── scoring/
│       │   └── gdpr-scoring-model.yaml  # agirliklar, esikler, skor formulu
│       └── templates/
│           ├── report-html.hbs          # HTML report sablonu
│           └── report-json.schema.json  # JSON report semasi
├── .claude/
│   └── commands/
│       └── rot-balance/
│           ├── core/
│           │   └── agents/rot-master.md       # /rot-master slash command
│           ├── security/
│           │   ├── rotate-keys.md             # /rotate-keys
│           │   ├── secret-sync.md             # /secret-sync
│           │   └── security-audit.md          # /security-audit
│           └── compliance/
│               ├── gdpr-audit.md              # /gdpr-audit
│               ├── gdpr-quick-check.md        # /gdpr-quick-check
│               └── compliance-report.md       # /compliance-report
```

### Faz 2: Agent Tanimlari (Markdown Format)

Her agent bir Markdown dosyasi. BMAD'deki XML-in-Markdown yerine daha okunabilir YAML frontmatter + Markdown body kullanilacak.

#### Agent Format:

```markdown
---
id: "gdpr-inspector"
name: "GDPR Inspector"
displayName: "Isabella"
icon: "🛡️"
module: "compliance"
role: "GDPR Compliance Analyst + Data Protection Auditor"
expertise:
  - gdpr-article-mapping
  - data-flow-analysis
  - consent-audit
  - dsar-process
  - breach-readiness
  - cross-border-transfer
  - retention-analysis
  - encryption-verification
temperature: 0.2
---

# GDPR Inspector Agent

## Identity
Senior GDPR compliance specialist with deep expertise in EU data protection 
regulation, Article 5-49 mapping, and practical implementation auditing.

## System Prompt
[Full system prompt for the AI engine]

## Menu
1. *full-audit* — Run complete GDPR compliance audit (13 domains)
2. *quick-check* — Quick compliance score (top-level only)
3. *check-domain [name]* — Audit a specific domain
4. *generate-report* — Generate HTML/JSON compliance report
5. *remediation-plan* — Create prioritized remediation roadmap
6. *help* — Show this menu

## Guidelines
- Score every check on 0-100 scale with evidence
- Map every finding to specific GDPR Article
- ...
```

#### Taninlanacak Agentlar:

| Agent | Module | Role |
|-------|--------|------|
| `rot-master` | core | Master orchestrator — BMAD-master benzeri |
| `key-guardian` | security | Key rotation specialist |
| `crypto-auditor` | security | Encryption & secret lifecycle |
| `gdpr-inspector` | compliance | GDPR compliance auditor |
| `dpo-advisor` | compliance | Data Protection Officer advisor |

### Faz 3: GDPR Scoring + Report Sistemi

#### 3.1 GDPR Check Domainleri (8 Domain, Tam Kapsam)

| # | Domain | GDPR Articles | Agirlik | Kontrol Sayisi |
|---|--------|---------------|---------|----------------|
| 1 | Data Inventory & Mapping | Art. 30 | 15% | 8 |
| 2 | Consent Management | Art. 6, 7, 8 | 15% | 7 |
| 3 | DSAR Readiness | Art. 15-22 | 12% | 8 |
| 4 | Breach Notification | Art. 33, 34 | 12% | 6 |
| 5 | DPO Designation | Art. 37-39 | 8% | 5 |
| 6 | Cross-Border Transfer | Art. 44-49 | 13% | 7 |
| 7 | Data Retention | Art. 5(1)(e), 17 | 12% | 6 |
| 8 | Encryption & Security | Art. 32 | 13% | 9 |
| | **Toplam** | | **100%** | **56** |

#### 3.2 Scoring Modeli

```yaml
# .rot-balance/compliance/scoring/gdpr-scoring-model.yaml
version: "1"
model: "gdpr-eu-2016/679"
total_checks: 56

domains:
  data-inventory:
    weight: 0.15
    articles: ["Art. 30"]
    checks:
      - id: DI-001
        name: "Processing Activities Register"
        description: "Is there a documented register of all processing activities?"
        severity: critical
        article: "Art. 30(1)"
        evidence_type: document
      - id: DI-002
        name: "Data Flow Mapping"
        description: "Are data flows mapped showing collection, storage, processing, and deletion?"
        severity: high
        article: "Art. 30(1)(b)"
        evidence_type: diagram
      - id: DI-003
        name: "Legal Basis Documentation"
        description: "Is the legal basis for each processing activity documented?"
        severity: critical
        article: "Art. 6(1)"
        evidence_type: document
      - id: DI-004
        name: "Third-Party Processor Inventory"
        description: "Is there an up-to-date inventory of all third-party data processors?"
        severity: high
        article: "Art. 28(1)"
        evidence_type: document
      - id: DI-005
        name: "Data Categories Classification"
        description: "Are personal data categories classified (special categories identified)?"
        severity: high
        article: "Art. 9"
        evidence_type: document
      - id: DI-006
        name: "Data Subject Categories"
        description: "Are categories of data subjects documented?"
        severity: medium
        article: "Art. 30(1)(c)"
        evidence_type: document
      - id: DI-007
        name: "Cross-Reference to Retention"
        description: "Does the register link to retention schedules?"
        severity: medium
        article: "Art. 30(1)(f)"
        evidence_type: document
      - id: DI-008
        name: "Regular Review Process"
        description: "Is the register reviewed and updated at least annually?"
        severity: medium
        article: "Art. 30"
        evidence_type: process

  consent-management:
    weight: 0.15
    articles: ["Art. 6", "Art. 7", "Art. 8"]
    checks:
      - id: CM-001
        name: "Consent Collection Mechanism"
        description: "Is consent collected through clear, affirmative action?"
        severity: critical
        article: "Art. 7(1)"
      - id: CM-002
        name: "Granular Consent Options"
        description: "Can data subjects give consent for specific processing purposes separately?"
        severity: high
        article: "Art. 6(1)(a)"
      - id: CM-003
        name: "Consent Withdrawal Mechanism"
        description: "Can data subjects withdraw consent as easily as they gave it?"
        severity: critical
        article: "Art. 7(3)"
      - id: CM-004
        name: "Consent Records"
        description: "Are consent records maintained with timestamp, scope, and method?"
        severity: high
        article: "Art. 7(1)"
      - id: CM-005
        name: "Child Consent (if applicable)"
        description: "Is parental consent obtained for children under 16?"
        severity: critical
        article: "Art. 8"
      - id: CM-006
        name: "Pre-ticked Boxes Prohibition"
        description: "Are pre-ticked consent boxes avoided?"
        severity: high
        article: "Art. 7(2)"
      - id: CM-007
        name: "Consent Re-validation"
        description: "Is consent periodically re-validated?"
        severity: medium
        article: "Art. 7"

  dsar-readiness:
    weight: 0.12
    articles: ["Art. 15-22"]
    checks:
      - id: DS-001
        name: "DSAR Process Documented"
        description: "Is there a documented DSAR handling process?"
        severity: critical
        article: "Art. 15"
      - id: DS-002
        name: "Identity Verification"
        description: "Is there a process to verify data subject identity?"
        severity: high
        article: "Art. 12(6)"
      - id: DS-003
        name: "30-Day Response SLA"
        description: "Can DSARs be fulfilled within 30 days?"
        severity: critical
        article: "Art. 12(3)"
      - id: DS-004
        name: "Right to Access"
        description: "Can all personal data for a subject be retrieved?"
        severity: critical
        article: "Art. 15"
      - id: DS-005
        name: "Right to Erasure"
        description: "Can personal data be deleted across all systems on request?"
        severity: critical
        article: "Art. 17"
      - id: DS-006
        name: "Right to Portability"
        description: "Can data be exported in machine-readable format?"
        severity: high
        article: "Art. 20"
      - id: DS-007
        name: "Right to Rectification"
        description: "Can data subjects correct inaccurate data?"
        severity: high
        article: "Art. 16"
      - id: DS-008
        name: "Automated Decision Safeguards"
        description: "Are safeguards in place for automated decision-making/profiling?"
        severity: high
        article: "Art. 22"

  breach-notification:
    weight: 0.12
    articles: ["Art. 33", "Art. 34"]
    checks:
      - id: BN-001
        name: "Breach Detection Capability"
        description: "Is there a mechanism to detect data breaches?"
        severity: critical
        article: "Art. 33"
      - id: BN-002
        name: "72-Hour Notification Process"
        description: "Can the supervisory authority be notified within 72 hours?"
        severity: critical
        article: "Art. 33(1)"
      - id: BN-003
        name: "Breach Response Plan"
        description: "Is there a documented incident response plan?"
        severity: critical
        article: "Art. 33"
      - id: BN-004
        name: "Data Subject Notification"
        description: "Is there a process to notify affected data subjects?"
        severity: high
        article: "Art. 34(1)"
      - id: BN-005
        name: "Breach Register"
        description: "Is a register of all breaches maintained?"
        severity: high
        article: "Art. 33(5)"
      - id: BN-006
        name: "Breach Simulation/Testing"
        description: "Are breach response procedures tested regularly?"
        severity: medium
        article: "Art. 33"

  dpo-designation:
    weight: 0.08
    articles: ["Art. 37-39"]
    checks:
      - id: DP-001
        name: "DPO Appointed (if required)"
        description: "Is a DPO appointed if processing requires one?"
        severity: critical
        article: "Art. 37(1)"
      - id: DP-002
        name: "DPO Independence"
        description: "Does the DPO operate independently without conflicts of interest?"
        severity: high
        article: "Art. 38(3)"
      - id: DP-003
        name: "DPO Contact Published"
        description: "Is the DPO's contact information publicly available?"
        severity: high
        article: "Art. 37(7)"
      - id: DP-004
        name: "DPO Involvement in DPIA"
        description: "Is the DPO involved in data protection impact assessments?"
        severity: high
        article: "Art. 35(2)"
      - id: DP-005
        name: "DPO Training & Resources"
        description: "Does the DPO have adequate resources and training?"
        severity: medium
        article: "Art. 38(2)"

  cross-border-transfer:
    weight: 0.13
    articles: ["Art. 44-49"]
    checks:
      - id: CB-001
        name: "Transfer Mechanism Identified"
        description: "Is there a lawful transfer mechanism for each international transfer?"
        severity: critical
        article: "Art. 44"
      - id: CB-002
        name: "Adequacy Decision Check"
        description: "Are transfers to non-adequate countries identified and protected?"
        severity: critical
        article: "Art. 45"
      - id: CB-003
        name: "Standard Contractual Clauses"
        description: "Are SCCs in place where no adequacy decision exists?"
        severity: critical
        article: "Art. 46(2)(c)"
      - id: CB-004
        name: "Transfer Impact Assessment"
        description: "Is a TIA conducted for high-risk transfers?"
        severity: high
        article: "Art. 46"
      - id: CB-005
        name: "Sub-Processor Chain"
        description: "Is the full sub-processor chain documented for international transfers?"
        severity: high
        article: "Art. 28(2)"
      - id: CB-006
        name: "Cloud Provider Locations"
        description: "Are cloud data storage locations documented and compliant?"
        severity: high
        article: "Art. 44"
      - id: CB-007
        name: "Schrems II Compliance"
        description: "Are supplementary measures in place post-Schrems II?"
        severity: high
        article: "Art. 46"

  data-retention:
    weight: 0.12
    articles: ["Art. 5(1)(e)", "Art. 17"]
    checks:
      - id: DR-001
        name: "Retention Schedule"
        description: "Is there a documented retention schedule for each data category?"
        severity: critical
        article: "Art. 5(1)(e)"
      - id: DR-002
        name: "Automated Deletion"
        description: "Is data automatically deleted when retention period expires?"
        severity: high
        article: "Art. 5(1)(e)"
      - id: DR-003
        name: "Backup Retention Alignment"
        description: "Are backup retention periods aligned with data retention policy?"
        severity: high
        article: "Art. 17(2)"
      - id: DR-004
        name: "Legal Hold Process"
        description: "Is there a process to suspend deletion during legal proceedings?"
        severity: medium
        article: "Art. 17(3)"
      - id: DR-005
        name: "Third-Party Deletion"
        description: "Are third parties required to delete data when retention expires?"
        severity: high
        article: "Art. 17(2)"
      - id: DR-006
        name: "Retention Audit Trail"
        description: "Is deletion of data logged and auditable?"
        severity: medium
        article: "Art. 5(2)"

  encryption-security:
    weight: 0.13
    articles: ["Art. 32"]
    checks:
      - id: ES-001
        name: "Encryption at Rest"
        description: "Is personal data encrypted at rest in all storage systems?"
        severity: critical
        article: "Art. 32(1)(a)"
      - id: ES-002
        name: "Encryption in Transit"
        description: "Is personal data encrypted in transit (TLS 1.2+)?"
        severity: critical
        article: "Art. 32(1)(a)"
      - id: ES-003
        name: "Key Management"
        description: "Is there a documented key management policy and rotation schedule?"
        severity: critical
        article: "Art. 32(1)"
      - id: ES-004
        name: "Access Control"
        description: "Is access to personal data restricted by role-based access control?"
        severity: critical
        article: "Art. 32(1)(b)"
      - id: ES-005
        name: "Key Rotation Frequency"
        description: "Are encryption keys rotated at least every 90 days?"
        severity: high
        article: "Art. 32(1)(d)"
      - id: ES-006
        name: "Audit Logging"
        description: "Are access and modification events logged?"
        severity: high
        article: "Art. 32(1)(d)"
      - id: ES-007
        name: "Vulnerability Scanning"
        description: "Is regular vulnerability scanning and pen testing conducted?"
        severity: high
        article: "Art. 32(1)(d)"
      - id: ES-008
        name: "Pseudonymisation"
        description: "Is pseudonymisation applied where feasible?"
        severity: medium
        article: "Art. 32(1)(a)"
      - id: ES-009
        name: "Resilience & Recovery"
        description: "Is there ability to restore availability and access in case of incident?"
        severity: high
        article: "Art. 32(1)(c)"

scoring:
  scale: 0-100
  grades:
    - range: [90, 100]
      grade: "A"
      label: "Excellent"
      color: "#22c55e"
      description: "Fully compliant, minor improvements possible"
    - range: [75, 89]
      grade: "B"
      label: "Good"
      color: "#84cc16"
      description: "Substantially compliant, some gaps to address"
    - range: [60, 74]
      grade: "C"
      label: "Adequate"
      color: "#eab308"
      description: "Basic compliance, significant gaps exist"
    - range: [40, 59]
      grade: "D"
      label: "Poor"
      color: "#f97316"
      description: "Below acceptable level, urgent remediation needed"
    - range: [0, 39]
      grade: "F"
      label: "Critical"
      color: "#ef4444"
      description: "Non-compliant, immediate action required"

  check_scoring:
    pass: 100
    partial: 50
    fail: 0
    not_applicable: null  # excluded from calculation

  severity_multiplier:
    critical: 1.5    # critical fails have outsized impact
    high: 1.2
    medium: 1.0
    low: 0.8
```

#### 3.3 Report Ciktisi

Workflow sonucunda olusacak report:
- **JSON**: Machine-readable, CI/CD'ye entegre edilebilir
- **HTML**: Dashboard-style gorusel rapor (skor gostergeleri, domain-bazli grafik, finding listesi)
- **Markdown**: Terminal-friendly tablo formati

```json
{
  "report": {
    "version": "1.0",
    "generated_at": "2026-05-27T14:00:00Z",
    "organization": "ACME Corp",
    "overall_score": 72,
    "overall_grade": "C",
    "domains": {
      "data-inventory": {
        "score": 85,
        "grade": "B",
        "checks_passed": 6,
        "checks_failed": 1,
        "checks_partial": 1,
        "findings": [
          {
            "check_id": "DI-003",
            "status": "fail",
            "severity": "critical",
            "article": "Art. 6(1)",
            "finding": "Legal basis not documented for 3 processing activities",
            "evidence": "...",
            "remediation": "Document legal basis for: analytics, marketing emails, partner API"
          }
        ]
      }
    },
    "critical_findings": 3,
    "high_findings": 7,
    "remediation_priority": [
      { "check_id": "DS-005", "domain": "dsar-readiness", "severity": "critical", "effort": "high" },
      { "check_id": "DI-003", "domain": "data-inventory", "severity": "critical", "effort": "medium" }
    ]
  }
}
```

### Faz 4: GDPR Audit Workflow

```yaml
# .rot-balance/compliance/workflows/gdpr-full-audit/workflow.yaml
name: gdpr-full-audit
description: "Complete GDPR compliance audit across 13 domains with scoring and report generation"
version: "1"
agents:
  primary: gdpr-inspector
  advisor: dpo-advisor
phases:
  - id: discovery
    name: "Infrastructure Discovery"
    description: "Scan cloud providers, discover data stores, map data flows"
    agent: gdpr-inspector
    actions:
      - plugin: aws
        action: list-secrets
      - plugin: aws
        action: list-iam-users
      - plugin: gcp
        action: list-secrets
      - plugin: azure
        action: list-key-vault-secrets
      - plugin: kubernetes
        action: list-secrets
    gate: auto

  - id: assessment
    name: "Domain Assessment"
    description: "Evaluate each GDPR domain against check criteria"
    agent: gdpr-inspector
    steps:
      - load: checks/data-inventory.yaml
      - load: checks/consent-management.yaml
      - load: checks/dsar-readiness.yaml
      - load: checks/breach-notification.yaml
      - load: checks/dpo-designation.yaml
      - load: checks/cross-border-transfer.yaml
      - load: checks/retention-policy.yaml
      - load: checks/encryption-audit.yaml
    gate: auto

  - id: scoring
    name: "Compliance Scoring"
    description: "Calculate weighted scores per domain and overall"
    agent: gdpr-inspector
    input: scoring/gdpr-scoring-model.yaml
    gate: auto

  - id: review
    name: "DPO Review"
    description: "DPO advisor reviews findings and adds regulatory context"
    agent: dpo-advisor
    gate: approval

  - id: reporting
    name: "Report Generation"
    description: "Generate compliance report in requested formats"
    agent: gdpr-inspector
    output:
      - format: json
        path: "{output_folder}/gdpr-report.json"
      - format: html
        path: "{output_folder}/gdpr-report.html"
      - format: markdown
        path: "{output_folder}/gdpr-report.md"
    gate: auto

onError: halt  # compliance audits should not rollback
```

### Faz 5: Claude Code Slash Commands

`.claude/commands/rot-balance/` altinda her skill icin bir MD dosyasi olusturulacak.

```markdown
# /gdpr-audit slash command ornegi:
---
description: 'Run complete GDPR compliance audit with scoring and report generation'
---

You must load and execute the GDPR full audit workflow.

1. LOAD {project-root}/.rot-balance/core/config.yaml and set {user_name}, {org_name}, {output_folder}
2. LOAD {project-root}/.rot-balance/compliance/agents/gdpr-inspector.md — embody this agent
3. LOAD {project-root}/.rot-balance/compliance/workflows/gdpr-full-audit/workflow.yaml
4. Execute all phases in order
5. For the assessment phase, LOAD each check YAML and evaluate
6. Calculate scores using {project-root}/.rot-balance/compliance/scoring/gdpr-scoring-model.yaml
7. Generate report and save to {output_folder}
8. Present summary with overall score and critical findings
```

### Faz 6: Init Komutu Yeniden Yaplandirma

`rot-balance init` komutu su adimlari yapacak:

1. `.rot-balance/` dizin yapisini olustur
2. Interaktif wizard:
   - Organization name, user name
   - Module secimi: `[core, security, compliance]`
   - Cloud provider secimi
   - AI engine secimi
3. Secilen modullerin agent/workflow dosyalarini kopyala
4. Manifest CSV'leri olustur
5. `config.yaml` olustur
6. `.claude/commands/rot-balance/` altina slash command'lari kopyala
7. `.env.example` ve `.gitignore` guncelle

---

## 3. Uygulama Siralama ve Oncelikler

| Sira | Faz | Aciklama | Bagimlilik | Tahmini Dosya |
|------|-----|----------|------------|---------------|
| 1 | Dizin yapisi | `.rot-balance/` iskelet + manifest | - | ~15 dosya |
| 2 | Agent tanimlari | 5 agent markdown dosyasi | Faz 1 | 5 dosya |
| 3 | GDPR checks | 8 domain check YAML dosyasi | Faz 1 | 8+ dosya |
| 4 | Scoring model | gdpr-scoring-model.yaml | Faz 3 | 1 dosya |
| 5 | Workflow YAML'lari | gdpr-full-audit, rotate-keys, security-audit | Faz 2,3 | 6+ dosya |
| 6 | Claude Code commands | Slash command MD dosyalari | Faz 2,5 | 6+ dosya |
| 7 | Init komutu refactor | Mevcut init.ts guncelleme | Faz 1-6 | 2-3 dosya |

---

## 4. BMAD vs rot-balance Karsilastirma Tablosu

| Ozellik | BMAD | rot-balance (Simdi) | rot-balance (Sonra) |
|---------|------|---------------------|---------------------|
| Kurulum | `npx bmad-cli init` | `pnpm install && build` | `rot-balance init` (BMAD-like) |
| Agent formati | Markdown/XML | TypeScript hardcoded | Markdown + YAML frontmatter |
| Workflow formati | YAML + instructions.md | TypeScript hardcoded | YAML + instructions.md |
| Agent discovery | CSV manifest | Code import | CSV manifest |
| Customization | YAML override dosyasi | Config merge + user YAML | YAML override (BMAD-like) |
| Claude Code | Slash commands | MCP only | Slash commands + MCP |
| Moduller | core, bmm, bmb | Tek monolith | core, security, compliance |
| Runtime engine | Yok (Claude Code'a delege) | AgentRuntime + WorkflowRunner | Korunacak (guc kaynagi) |
| GDPR | Yok | Yok | 8 domain, 56 check, scoring |
| Key rotation | Yok | Template YAML (calismiyor) | Agent + workflow (calisan) |
| Transactional | Yok | LIFO rollback | Korunacak |
| Multi-model | Yok | 12 AI adapter | Korunacak |
| Report | Yok | Yok | JSON + HTML + Markdown |

---

## 5. Teknik Kararlar

1. **Mevcut TypeScript engine korunacak** — AgentRuntime, WorkflowRunner, Orchestrator, RollbackEngine bizim diferansiyator. BMAD'de bunlar yok, o sadece Claude Code'a delege ediyor.

2. **Agent tanimlari dual-mode olacak** — Hem `.rot-balance/` altinda Markdown dosyasi (BMAD uyumlulugu), hem runtime'da TypeScript AgentDefinition'a parse edilecek.

3. **Check YAML'lari yeni bir kavram** — BMAD'de compliance check konsepti yok. Bu bizim domain-spesifik inovasyon. Check → Score → Report pipeline'i tamamen yeni.

4. **Claude Code slash commands BMAD yaklasimiyla** — `.claude/commands/rot-balance/` altinda MD dosyalari, BMAD'in `.claude/commands/bmad/` yapisiyla paralel.

5. **Modular init** — BMAD gibi modul secimli kurulum. Kullanici sadece `compliance` modulu isteyebilir, sadece `security` isteyebilir, ya da hepsini.

---

## 6. Evrensel Skill Dagitimi (Platform-Agnostic)

### 6.1 Tasarim Karari

rot-balance skill'leri hicbir AI aracina bagimli olmayacak. Saf Markdown `SKILL.md` formati kullanilacak — bu format su platformlarda dogrudan calisir:

| Platform | Skills Dizini | Otomatik Yukleme |
|----------|--------------|------------------|
| Claude Code | `.claude/skills/` | Evet |
| Cursor | `.cursor/skills/` | Evet |
| Gemini CLI | `.gemini/skills/` | Evet |
| GitHub Copilot | `.github/agents/` | Evet |
| Windsurf | `.agents/skills/` | Evet |
| OpenCode | `.opencode/skills/` | Evet |
| Codex CLI | `.codex/skills/` | Evet |

### 6.2 Skill Formati (Evrensel)

```markdown
---
name: gdpr-audit
description: "Run a complete GDPR compliance audit across 13 domains (116 checks) with weighted scoring. Use when assessing GDPR compliance, generating a compliance score, or producing a compliance report."
---

# GDPR Full Audit

## Context
You are a senior GDPR compliance auditor...

## Instructions
1. Load the GDPR scoring model from .rot-balance/compliance/scoring/
2. Execute checks for each domain
3. Calculate weighted scores
4. Generate report

## Check Domains
[Embedded check definitions — self-contained, no external dependency]
```

### 6.3 Kurulum

```bash
rot-balance init                     # .rot-balance/ + skills/ olusturur
rot-balance init --ide cursor        # .cursor/skills/ altina kopyalar
rot-balance init --ide claude-code   # .claude/skills/ altina kopyalar
rot-balance init --ide all           # tum platformlara kopyalar
```

### 6.4 Repo Yapisi (Evrensel)

```
rot-balance/
├── skills/                        # EVRENSEL SKILL DOSYALARI (repo kokunde)
│   ├── key-rotation/
│   │   └── SKILL.md
│   ├── gdpr-audit/
│   │   └── SKILL.md
│   ├── gdpr-quick-check/
│   │   └── SKILL.md
│   ├── secret-sync/
│   │   └── SKILL.md
│   ├── security-audit/
│   │   └── SKILL.md
│   └── compliance-report/
│       └── SKILL.md
├── .rot-balance/                  # RUNTIME CONFIG (rot-balance init ile olusur)
│   ├── _cfg/
│   │   ├── manifest.yaml
│   │   ├── agent-manifest.csv
│   │   └── workflow-manifest.csv
│   ├── core/
│   │   └── config.yaml
│   ├── security/
│   │   ├── agents/
│   │   └── workflows/
│   └── compliance/
│       ├── agents/
│       ├── workflows/
│       ├── checks/                # 8 GDPR check YAML
│       └── scoring/
├── packages/                      # MEVCUT RUNTIME ENGINE (degismez)
│   ├── core/
│   ├── cli/
│   ├── ai-*/
│   ├── plugin-*/
│   └── mcp-server/
├── docs/
└── package.json
```
