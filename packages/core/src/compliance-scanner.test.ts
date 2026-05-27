import { describe, it, expect, vi } from "vitest";
import { ComplianceScanner } from "./compliance-scanner.js";
import type { ComplianceDomain, ComplianceCheck } from "./compliance-scanner.js";
import type { Plugin, PluginConfig, ActionResult, UndoFunction, ActionDefinition } from "./types/plugin.js";

function mockPlugin(executeResult: ActionResult): Plugin {
  return {
    name: "mock",
    version: "1.0.0",
    description: "Mock plugin for testing",
    actions: {} as Record<string, ActionDefinition>,
    initialize: vi.fn().mockResolvedValue(undefined),
    execute: vi.fn().mockResolvedValue(executeResult),
    rollback: vi.fn().mockResolvedValue((() => {}) as UndoFunction),
    destroy: vi.fn().mockResolvedValue(undefined),
  };
}

function makeDomain(overrides: Partial<ComplianceDomain> = {}): ComplianceDomain {
  return {
    domain: "test-domain",
    name: "Test Domain",
    weight: 1.0,
    articles: ["Art. 1"],
    checks: [
      {
        id: "T-001",
        name: "Test Check",
        description: "A test check",
        severity: "high",
        article: "Art. 1",
        evidenceType: "technical",
        scanType: "auto",
        scanMethod: "test method",
      },
    ],
    ...overrides,
  };
}

describe("ComplianceScanner", () => {
  it("skips interview-only checks", async () => {
    const scanner = new ComplianceScanner();
    scanner.loadDomains([
      makeDomain({
        checks: [
          {
            id: "I-001",
            name: "Interview Check",
            description: "Needs human",
            severity: "high",
            article: "Art. 1",
            evidenceType: "document",
            scanType: "interview",
          },
        ],
      }),
    ]);

    const report = await scanner.scan();
    expect(report.summary.skipped).toBe(1);
    expect(report.domains[0].checkResults[0].status).toBe("skipped");
  });

  it("reports pass when no findings", async () => {
    const plugin = mockPlugin({
      success: true,
      data: { findings: [] },
    });

    const scanner = new ComplianceScanner();
    scanner.registerPlugin("mock", plugin, {});
    scanner.loadDomains([makeDomain()]);
    scanner.addBinding({
      checkId: "T-001",
      plugin: "mock",
      action: "test-action",
      params: {},
    });

    const report = await scanner.scan();
    expect(report.summary.passed).toBe(1);
    expect(report.domains[0].checkResults[0].status).toBe("pass");
    expect(report.domains[0].checkResults[0].score).toBe(1.0);
  });

  it("reports fail when critical findings exist", async () => {
    const plugin = mockPlugin({
      success: true,
      data: {
        findings: [{ severity: "critical", message: "Encryption missing" }],
      },
    });

    const scanner = new ComplianceScanner();
    scanner.registerPlugin("mock", plugin, {});
    scanner.loadDomains([makeDomain()]);
    scanner.addBinding({
      checkId: "T-001",
      plugin: "mock",
      action: "test-action",
      params: {},
    });

    const report = await scanner.scan();
    expect(report.summary.failed).toBe(1);
    expect(report.domains[0].checkResults[0].status).toBe("fail");
    expect(report.domains[0].checkResults[0].score).toBe(0);
  });

  it("reports error when plugin execution fails", async () => {
    const plugin = mockPlugin({
      success: false,
      data: { message: "Access denied" },
    });

    const scanner = new ComplianceScanner();
    scanner.registerPlugin("mock", plugin, {});
    scanner.loadDomains([makeDomain()]);
    scanner.addBinding({
      checkId: "T-001",
      plugin: "mock",
      action: "test-action",
      params: {},
    });

    const report = await scanner.scan();
    expect(report.summary.errors).toBe(1);
    expect(report.domains[0].checkResults[0].status).toBe("error");
  });

  it("reports error when plugin is not registered", async () => {
    const scanner = new ComplianceScanner();
    scanner.loadDomains([makeDomain()]);
    scanner.addBinding({
      checkId: "T-001",
      plugin: "nonexistent",
      action: "test-action",
      params: {},
    });

    const report = await scanner.scan();
    expect(report.summary.errors).toBe(1);
  });

  it("calculates weighted total score across domains", async () => {
    const passingPlugin = mockPlugin({ success: true, data: { findings: [] } });
    const failingPlugin = mockPlugin({
      success: true,
      data: { findings: [{ severity: "critical", message: "fail" }] },
    });

    const scanner = new ComplianceScanner();
    scanner.registerPlugin("pass", passingPlugin, {});
    scanner.registerPlugin("fail", failingPlugin, {});

    scanner.loadDomains([
      makeDomain({
        domain: "d1",
        weight: 0.5,
        checks: [{
          id: "D1-001", name: "Pass", description: "", severity: "high",
          article: "Art. 1", evidenceType: "technical", scanType: "auto", scanMethod: "",
        }],
      }),
      makeDomain({
        domain: "d2",
        weight: 0.5,
        checks: [{
          id: "D2-001", name: "Fail", description: "", severity: "high",
          article: "Art. 2", evidenceType: "technical", scanType: "auto", scanMethod: "",
        }],
      }),
    ]);

    scanner.addBinding({ checkId: "D1-001", plugin: "pass", action: "a", params: {} });
    scanner.addBinding({ checkId: "D2-001", plugin: "fail", action: "b", params: {} });

    const report = await scanner.scan();
    expect(report.totalScore).toBeGreaterThan(0);
    expect(report.totalScore).toBeLessThan(100);
    expect(report.grade).toBeDefined();
  });

  it("assigns correct grades", async () => {
    const scanner = new ComplianceScanner();
    scanner.loadDomains([]);
    const report = await scanner.scan();
    expect(report.totalScore).toBe(0);
    expect(report.grade).toBe("F");
  });

  it("marks checks with applicable:false as n/a and excludes from scoring", async () => {
    const passingPlugin = mockPlugin({ success: true, data: { findings: [] } });

    const scanner = new ComplianceScanner();
    scanner.registerPlugin("mock", passingPlugin, {});
    scanner.loadDomains([
      makeDomain({
        checks: [
          {
            id: "T-001", name: "Applicable Check", description: "", severity: "high",
            article: "Art. 1", evidenceType: "technical", scanType: "auto", scanMethod: "",
          },
          {
            id: "T-002", name: "Not Applicable", description: "", severity: "critical",
            article: "Art. 8", evidenceType: "technical", scanType: "auto", scanMethod: "",
            applicable: false,
          },
        ],
      }),
    ]);
    scanner.addBinding({ checkId: "T-001", plugin: "mock", action: "a", params: {} });

    const report = await scanner.scan();
    expect(report.summary.na).toBe(1);
    expect(report.summary.passed).toBe(1);
    expect(report.domains[0].checkResults[1].status).toBe("n/a");
    expect(report.domains[0].score).toBe(100);
  });

  it("marks checks as n/a when plugin returns notApplicable", async () => {
    const naPlugin = mockPlugin({
      success: true,
      data: { notApplicable: true, reason: "No child data processing" },
    });

    const scanner = new ComplianceScanner();
    scanner.registerPlugin("mock", naPlugin, {});
    scanner.loadDomains([makeDomain()]);
    scanner.addBinding({ checkId: "T-001", plugin: "mock", action: "a", params: {} });

    const report = await scanner.scan();
    expect(report.summary.na).toBe(1);
    expect(report.domains[0].checkResults[0].status).toBe("n/a");
    expect(report.domains[0].checkResults[0].findings[0].message).toBe("No child data processing");
  });

  it("handles partial findings (high but not critical)", async () => {
    const plugin = mockPlugin({
      success: true,
      data: {
        findings: [{ severity: "medium", message: "Minor issue" }],
      },
    });

    const scanner = new ComplianceScanner();
    scanner.registerPlugin("mock", plugin, {});
    scanner.loadDomains([makeDomain()]);
    scanner.addBinding({
      checkId: "T-001",
      plugin: "mock",
      action: "test-action",
      params: {},
    });

    const report = await scanner.scan();
    expect(report.summary.partial).toBe(1);
    expect(report.domains[0].checkResults[0].status).toBe("partial");
    expect(report.domains[0].checkResults[0].score).toBe(0.6);
  });
});
