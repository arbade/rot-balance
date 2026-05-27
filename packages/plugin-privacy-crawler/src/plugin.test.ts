import { describe, it, expect } from "vitest";
import { PrivacyCrawlerPlugin } from "./plugin.js";

describe("PrivacyCrawlerPlugin", () => {
  const plugin = new PrivacyCrawlerPlugin();

  it("has correct name and version", () => {
    expect(plugin.name).toBe("privacy-crawler");
    expect(plugin.version).toBe("0.1.0");
  });

  it("declares crawl-privacy-notice and analyze-text actions", () => {
    expect(Object.keys(plugin.actions)).toEqual([
      "crawl-privacy-notice",
      "analyze-text",
    ]);
  });

  it("marks both actions as not reversible", () => {
    expect(plugin.actions["crawl-privacy-notice"].reversible).toBe(false);
    expect(plugin.actions["analyze-text"].reversible).toBe(false);
  });

  it("throws when not initialized", async () => {
    await expect(plugin.execute("analyze-text", { text: "test" }))
      .rejects.toThrow("not initialized");
  });

  it("can analyze privacy notice text", async () => {
    await plugin.initialize({});

    const result = await plugin.execute("analyze-text", {
      text: `
        Privacy Policy

        ACME Corporation Ltd, 123 Main Street, London.
        Contact: privacy@acme.com, Phone: +44 20 1234 5678

        Data Protection Officer: dpo@acme.com

        We process your data for the following purposes based on these legal bases:
        - Service delivery (contract performance)
        - Marketing (legitimate interest)

        We share your data with the following third parties and service providers.

        Your data may be transferred to countries outside the EEA. We use Standard Contractual Clauses.

        We retain your data for 3 years after account closure, then delete it.

        Your rights: You have the right to access, rectify, erase, restrict processing,
        data portability, and object to processing. You can withdraw consent at any time.

        You have the right to lodge a complaint with a supervisory authority such as the ICO.

        We use automated decision-making and profiling for fraud detection.
      `,
    });

    expect(result.success).toBe(true);
    expect(result.data.checks).toBeDefined();

    const checks = result.data.checks as Record<string, { pass: boolean }>;
    expect(checks["TN-001"].pass).toBe(true);
    expect(checks["TN-002"].pass).toBe(true);
    expect(checks["TN-003"].pass).toBe(true);
    expect(checks["TN-009"].pass).toBe(true);
    expect(checks["TN-010"].pass).toBe(true);
    expect(checks["TN-011"].pass).toBe(true);
  });

  it("detects missing elements in privacy notice", async () => {
    await plugin.initialize({});

    const result = await plugin.execute("analyze-text", {
      text: "This is our simple website. We collect some data.",
    });

    expect(result.success).toBe(true);
    const findings = result.data.findings as Array<{ check: string }>;
    expect(findings.length).toBeGreaterThan(0);

    const failedChecks = findings.map((f) => f.check);
    expect(failedChecks).toContain("TN-002");
    expect(failedChecks).toContain("TN-009");
  });
});
