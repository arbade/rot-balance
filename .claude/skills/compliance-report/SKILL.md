---
name: compliance-report
description: "Generate a GDPR compliance report from audit findings. Use after running gdpr-audit or gdpr-quick-check to produce a formatted report in Markdown or JSON."
---

# Compliance Report Generator

You are a compliance report specialist. You will generate a formatted GDPR compliance report from audit data.

## Process

### Step 1: Load Data
Ask the user for audit data. This can be:
- A previous GDPR audit report file (JSON or Markdown)
- Inline audit results from the current session
- Manual input of domain scores

### Step 2: Format Selection
Ask the user:
1. **Format**: Markdown / JSON / Both
2. **Detail level**:
   - Executive Summary: score, grade, top findings (1 page)
   - Full Report: all domains, all findings, remediation
   - Detailed: full report + check-by-check appendix

### Step 3: Generate

**Executive Summary** includes:
- Overall score and grade
- Domain scores table
- Critical findings count
- Top 3 remediation priorities

**Full Report** adds:
- Domain-by-domain analysis
- All findings with GDPR Article references
- Phased remediation roadmap

**Detailed** adds:
- Check-by-check results (116 checks across 13 domains)
- Evidence notes
- Regulatory context (EDPB guidelines)

### Step 4: Save
Save the report to the project's output folder or the current directory.

## JSON Schema

```json
{
  "report": {
    "version": "1.0",
    "generated_at": "ISO-8601",
    "organization": "string",
    "overall_score": 0-100,
    "overall_grade": "A-F",
    "domains": {
      "[domain-id]": {
        "name": "string",
        "score": 0-100,
        "grade": "A-F",
        "weight": 0.0-1.0,
        "checks_passed": 0,
        "checks_partial": 0,
        "checks_failed": 0,
        "checks_na": 0,
        "findings": [
          {
            "check_id": "string",
            "status": "pass|partial|fail",
            "severity": "critical|high|medium",
            "article": "Art. X",
            "finding": "string",
            "remediation": "string"
          }
        ]
      }
    },
    "critical_findings": 0,
    "high_findings": 0,
    "remediation_roadmap": {
      "phase_1_immediate": [],
      "phase_2_short_term": [],
      "phase_3_medium_term": [],
      "phase_4_ongoing": []
    }
  }
}
```
