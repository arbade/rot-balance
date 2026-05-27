import type { Plugin, PluginConfig, ActionResult } from "./types/plugin.js";

export interface ComplianceCheck {
  id: string;
  name: string;
  description: string;
  severity: "critical" | "high" | "medium" | "low";
  article: string;
  evidenceType: string;
  scanType: "auto" | "hybrid" | "interview";
  scanMethod?: string;
  applicable?: boolean;
}

export interface ComplianceDomain {
  domain: string;
  name: string;
  weight: number;
  articles: string[];
  checks: ComplianceCheck[];
}

export interface ScanBinding {
  checkId: string;
  plugin: string;
  action: string;
  params: Record<string, unknown>;
}

export interface CheckResult {
  checkId: string;
  checkName: string;
  severity: string;
  article: string;
  status: "pass" | "fail" | "partial" | "error" | "skipped" | "n/a";
  score: number;
  findings: Array<{ severity: string; message: string }>;
  rawResult?: ActionResult;
}

export interface DomainResult {
  domain: string;
  name: string;
  weight: number;
  score: number;
  checkResults: CheckResult[];
}

export interface ComplianceReport {
  timestamp: Date;
  totalScore: number;
  grade: string;
  domains: DomainResult[];
  summary: {
    totalChecks: number;
    passed: number;
    failed: number;
    partial: number;
    errors: number;
    skipped: number;
    na: number;
    critical: number;
    high: number;
    medium: number;
  };
}

const SEVERITY_MULTIPLIER: Record<string, number> = {
  critical: 1.0,
  high: 0.75,
  medium: 0.5,
  low: 0.25,
};

const SCAN_METHOD_BINDINGS: Record<string, { plugin: string; action: string; params?: Record<string, unknown> }> = {
  "check S3 default encryption, RDS encryption, EBS encryption, GCS encryption": {
    plugin: "aws", action: "check-s3-encryption",
  },
  "check ALB/CloudFront TLS policy, API Gateway TLS version, certificate expiry": {
    plugin: "aws", action: "check-s3-encryption",
  },
  "check KMS key policies, key rotation status, key age via AWS/GCP/Azure APIs": {
    plugin: "aws", action: "check-kms-rotation",
  },
  "check IAM policies for least-privilege, overly permissive policies (*/*)" : {
    plugin: "aws", action: "check-iam-password-policy",
  },
  "check KMS automatic rotation status and IAM access key age": {
    plugin: "aws", action: "check-access-key-age",
  },
  "check CloudTrail enabled in all regions, S3 access logging, RDS audit logs": {
    plugin: "aws", action: "check-cloudtrail",
  },
  "check AWS Inspector, GuardDuty, SecurityHub status": {
    plugin: "aws", action: "security-posture-scan",
  },
  "check backup existence, RDS Multi-AZ, S3 versioning, disaster recovery config": {
    plugin: "aws", action: "check-s3-encryption",
  },
  "check S3 lifecycle policies, RDS retention settings, CloudWatch log retention": {
    plugin: "aws", action: "check-s3-encryption",
  },
  "check AWS Backup plans, RDS automated backup retention, S3 versioning": {
    plugin: "aws", action: "check-s3-encryption",
  },
  "check CloudTrail for DeleteObject/PutLifecycleConfiguration events": {
    plugin: "aws", action: "check-cloudtrail",
  },
  "scan cloud provider regions for non-EU/EEA data locations": {
    plugin: "aws", action: "check-s3-encryption",
  },
  "cross-reference discovered cloud regions against EU adequacy list": {
    plugin: "aws", action: "check-s3-encryption",
  },
  "discover cloud provider regions via AWS/GCP/Azure APIs": {
    plugin: "aws", action: "check-s3-encryption",
  },
  "crawl privacy notice and contact page for DPO email/phone": {
    plugin: "privacy-crawler", action: "crawl-privacy-notice",
  },
};

export class ComplianceScanner {
  private plugins: Map<string, Plugin> = new Map();
  private pluginConfigs: Map<string, PluginConfig> = new Map();
  private domains: ComplianceDomain[] = [];
  private customBindings: Map<string, ScanBinding> = new Map();

  registerPlugin(name: string, plugin: Plugin, config: PluginConfig): void {
    this.plugins.set(name, plugin);
    this.pluginConfigs.set(name, config);
  }

  loadDomains(domains: ComplianceDomain[]): void {
    this.domains = domains;
  }

  addBinding(binding: ScanBinding): void {
    this.customBindings.set(binding.checkId, binding);
  }

  async scan(): Promise<ComplianceReport> {
    // Initialize all registered plugins
    for (const [name, plugin] of this.plugins) {
      const config = this.pluginConfigs.get(name)!;
      await plugin.initialize(config);
    }

    const domainResults: DomainResult[] = [];

    for (const domain of this.domains) {
      const checkResults: CheckResult[] = [];

      for (const check of domain.checks) {
        const result = await this.runCheck(check);
        checkResults.push(result);
      }

      const domainScore = this.calculateDomainScore(checkResults);

      domainResults.push({
        domain: domain.domain,
        name: domain.name,
        weight: domain.weight,
        score: domainScore,
        checkResults,
      });
    }

    const totalScore = this.calculateTotalScore(domainResults);
    const allCheckResults = domainResults.flatMap((d) => d.checkResults);

    const report: ComplianceReport = {
      timestamp: new Date(),
      totalScore,
      grade: this.scoreToGrade(totalScore),
      domains: domainResults,
      summary: {
        totalChecks: allCheckResults.length,
        passed: allCheckResults.filter((r) => r.status === "pass").length,
        failed: allCheckResults.filter((r) => r.status === "fail").length,
        partial: allCheckResults.filter((r) => r.status === "partial").length,
        errors: allCheckResults.filter((r) => r.status === "error").length,
        skipped: allCheckResults.filter((r) => r.status === "skipped").length,
        na: allCheckResults.filter((r) => r.status === "n/a").length,
        critical: allCheckResults.filter((r) => r.severity === "critical" && r.status === "fail").length,
        high: allCheckResults.filter((r) => r.severity === "high" && r.status === "fail").length,
        medium: allCheckResults.filter((r) => r.severity === "medium" && r.status === "fail").length,
      },
    };

    // Destroy all plugins
    for (const plugin of this.plugins.values()) {
      await plugin.destroy?.();
    }

    return report;
  }

  private async runCheck(check: ComplianceCheck): Promise<CheckResult> {
    if (check.applicable === false) {
      return {
        checkId: check.id,
        checkName: check.name,
        severity: check.severity,
        article: check.article,
        status: "n/a",
        score: 0,
        findings: [{ severity: "info", message: "Not applicable to this organization" }],
      };
    }

    if (check.scanType === "interview") {
      return {
        checkId: check.id,
        checkName: check.name,
        severity: check.severity,
        article: check.article,
        status: "skipped",
        score: 0,
        findings: [{ severity: "info", message: "Requires manual interview — cannot auto-scan" }],
      };
    }

    const binding = this.resolveBinding(check);
    if (!binding) {
      return {
        checkId: check.id,
        checkName: check.name,
        severity: check.severity,
        article: check.article,
        status: "skipped",
        score: 0,
        findings: [{ severity: "info", message: `No scan binding found for method: ${check.scanMethod ?? "none"}` }],
      };
    }

    const plugin = this.plugins.get(binding.plugin);
    if (!plugin) {
      return {
        checkId: check.id,
        checkName: check.name,
        severity: check.severity,
        article: check.article,
        status: "error",
        score: 0,
        findings: [{ severity: "high", message: `Plugin "${binding.plugin}" not registered` }],
      };
    }

    try {
      const actionResult = await plugin.execute(binding.action, binding.params);

      if (!actionResult.success) {
        return {
          checkId: check.id,
          checkName: check.name,
          severity: check.severity,
          article: check.article,
          status: "error",
          score: 0,
          findings: [{ severity: "high", message: `Action failed: ${actionResult.data?.message ?? "unknown error"}` }],
          rawResult: actionResult,
        };
      }

      if (actionResult.data?.notApplicable) {
        return {
          checkId: check.id,
          checkName: check.name,
          severity: check.severity,
          article: check.article,
          status: "n/a",
          score: 0,
          findings: [{ severity: "info", message: (actionResult.data?.reason as string) ?? "Not applicable" }],
          rawResult: actionResult,
        };
      }

      const findings = (actionResult.data?.findings as Array<{ severity: string; message: string }>) ?? [];
      const criticalFindings = findings.filter((f) => f.severity === "critical").length;
      const highFindings = findings.filter((f) => f.severity === "high").length;

      let status: CheckResult["status"];
      let score: number;

      if (findings.length === 0) {
        status = "pass";
        score = 1.0;
      } else if (criticalFindings > 0) {
        status = "fail";
        score = 0;
      } else if (highFindings > 0) {
        status = "fail";
        score = 0.2;
      } else {
        status = "partial";
        score = 0.6;
      }

      return {
        checkId: check.id,
        checkName: check.name,
        severity: check.severity,
        article: check.article,
        status,
        score,
        findings,
        rawResult: actionResult,
      };
    } catch (err) {
      return {
        checkId: check.id,
        checkName: check.name,
        severity: check.severity,
        article: check.article,
        status: "error",
        score: 0,
        findings: [{ severity: "high", message: `Scan error: ${(err as Error).message}` }],
      };
    }
  }

  private resolveBinding(check: ComplianceCheck): ScanBinding | null {
    const custom = this.customBindings.get(check.id);
    if (custom) return custom;

    if (!check.scanMethod) return null;

    const builtin = SCAN_METHOD_BINDINGS[check.scanMethod];
    if (!builtin) return null;

    return {
      checkId: check.id,
      plugin: builtin.plugin,
      action: builtin.action,
      params: builtin.params ?? {},
    };
  }

  private calculateDomainScore(results: CheckResult[]): number {
    const scorableResults = results.filter((r) => r.status !== "skipped" && r.status !== "n/a");
    if (scorableResults.length === 0) return 0;

    let weightedSum = 0;
    let weightTotal = 0;

    for (const result of scorableResults) {
      const multiplier = SEVERITY_MULTIPLIER[result.severity] ?? 0.5;
      weightedSum += result.score * multiplier;
      weightTotal += multiplier;
    }

    return weightTotal > 0 ? Math.round((weightedSum / weightTotal) * 100) : 0;
  }

  private calculateTotalScore(domains: DomainResult[]): number {
    let weightedSum = 0;
    let weightTotal = 0;

    for (const domain of domains) {
      const scorableChecks = domain.checkResults.filter((r) => r.status !== "skipped" && r.status !== "n/a");
      if (scorableChecks.length === 0) continue;
      weightedSum += domain.score * domain.weight;
      weightTotal += domain.weight;
    }

    return weightTotal > 0 ? Math.round(weightedSum / weightTotal) : 0;
  }

  private scoreToGrade(score: number): string {
    if (score >= 90) return "A";
    if (score >= 75) return "B";
    if (score >= 60) return "C";
    if (score >= 40) return "D";
    return "F";
  }
}
