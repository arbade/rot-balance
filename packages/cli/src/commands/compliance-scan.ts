import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import type { ComplianceDomain, ComplianceCheck } from "@rot-balance/core";
import { ComplianceScanner } from "@rot-balance/core";
import { AWSPlugin } from "@rot-balance/plugin-aws";
import { PrivacyCrawlerPlugin } from "@rot-balance/plugin-privacy-crawler";
import type { PluginConfig } from "@rot-balance/core";

interface RawCheck {
  id: string;
  name: string;
  description: string;
  severity: string;
  article: string;
  evidence_type: string;
  scan_type: string;
  scan_method?: string;
}

interface RawDomain {
  domain: string;
  name: string;
  weight: number;
  articles: string[];
  checks: RawCheck[];
}

export async function loadComplianceDomains(checksDir: string): Promise<ComplianceDomain[]> {
  const files = await readdir(checksDir);
  const yamlFiles = files.filter((f) => f.endsWith(".yaml") || f.endsWith(".yml"));
  const domains: ComplianceDomain[] = [];

  for (const file of yamlFiles) {
    const content = await readFile(join(checksDir, file), "utf-8");
    const raw: RawDomain = parseYaml(content);

    const checks: ComplianceCheck[] = (raw.checks ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      severity: c.severity as ComplianceCheck["severity"],
      article: c.article,
      evidenceType: c.evidence_type,
      scanType: c.scan_type as ComplianceCheck["scanType"],
      scanMethod: c.scan_method,
    }));

    domains.push({
      domain: raw.domain,
      name: raw.name,
      weight: raw.weight,
      articles: raw.articles,
      checks,
    });
  }

  return domains;
}

export async function runComplianceScan(
  checksDir: string,
  awsConfig?: PluginConfig,
  privacyCrawlerConfig?: PluginConfig & { targetUrl?: string },
): Promise<void> {
  const domains = await loadComplianceDomains(checksDir);

  const scanner = new ComplianceScanner();
  scanner.loadDomains(domains);

  if (awsConfig) {
    scanner.registerPlugin("aws", new AWSPlugin(), awsConfig);
  }

  scanner.registerPlugin("privacy-crawler", new PrivacyCrawlerPlugin(), privacyCrawlerConfig ?? {});

  if (privacyCrawlerConfig?.targetUrl) {
    scanner.addBinding({
      checkId: "TN-001",
      plugin: "privacy-crawler",
      action: "crawl-privacy-notice",
      params: { targetUrl: privacyCrawlerConfig.targetUrl },
    });
  }

  const report = await scanner.scan();

  console.log("\n=== GDPR Compliance Scan Report ===\n");
  console.log(`Date: ${report.timestamp.toISOString()}`);
  console.log(`Overall Score: ${report.totalScore}/100 (Grade: ${report.grade})\n`);

  console.log("--- Summary ---");
  console.log(`Total Checks: ${report.summary.totalChecks}`);
  console.log(`  Passed:  ${report.summary.passed}`);
  console.log(`  Failed:  ${report.summary.failed}`);
  console.log(`  Partial: ${report.summary.partial}`);
  console.log(`  Errors:  ${report.summary.errors}`);
  console.log(`  Skipped: ${report.summary.skipped} (interview-only)`);
  console.log(`  N/A:     ${report.summary.na} (not applicable)`);
  console.log(`\nCritical Failures: ${report.summary.critical}`);
  console.log(`High Failures:     ${report.summary.high}`);
  console.log(`Medium Failures:   ${report.summary.medium}\n`);

  console.log("--- Domain Scores ---");
  for (const domain of report.domains) {
    const scorable = domain.checkResults.filter((r) => r.status !== "skipped" && r.status !== "n/a");
    const autoScanned = scorable.length;
    const passed = scorable.filter((r) => r.status === "pass").length;
    const icon = domain.score >= 75 ? "+" : domain.score >= 50 ? "~" : "-";
    console.log(
      `[${icon}] ${domain.name.padEnd(35)} ${String(domain.score).padStart(3)}/100  (${passed}/${autoScanned} auto-checks passed, weight: ${domain.weight})`,
    );
  }

  const failedChecks = report.domains
    .flatMap((d) => d.checkResults)
    .filter((r) => r.status === "fail");

  if (failedChecks.length > 0) {
    console.log("\n--- Failed Checks ---");
    for (const check of failedChecks) {
      console.log(`\n  [${check.severity.toUpperCase()}] ${check.checkId}: ${check.checkName} (${check.article})`);
      for (const finding of check.findings) {
        console.log(`    - ${finding.message}`);
      }
    }
  }

  console.log("\n=== End of Report ===\n");
}
