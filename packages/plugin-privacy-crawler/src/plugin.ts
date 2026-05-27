import type {
  Plugin,
  PluginConfig,
  ActionDefinition,
  ActionResult,
  UndoFunction,
  DiscoveryResult,
} from "@rot-balance/core";

interface TransparencyFinding {
  severity: string;
  check: string;
  message: string;
}

interface CrawlResult {
  url: string;
  status: number;
  contentLength: number;
  text: string;
}

const PRIVACY_PATHS = [
  "/privacy",
  "/privacy-policy",
  "/privacypolicy",
  "/datenschutz",
  "/legal/privacy",
  "/terms/privacy",
  "/cookie-policy",
];

export class PrivacyCrawlerPlugin implements Plugin {
  readonly name = "privacy-crawler";
  readonly version = "0.1.0";
  readonly description =
    "Privacy notice crawler — crawl URLs and verify GDPR Art. 12-14 transparency requirements";

  readonly actions: Record<string, ActionDefinition> = {
    "crawl-privacy-notice": {
      name: "crawl-privacy-notice",
      description: "Crawl a URL to find and analyze the privacy notice for GDPR Art. 12-14 compliance",
      inputSchema: {
        type: "object",
        required: ["targetUrl"],
        properties: {
          targetUrl: { type: "string", description: "Base URL of the website to crawl (e.g., https://example.com)" },
        },
      },
      outputSchema: {
        type: "object",
        properties: {
          privacyNoticeFound: { type: "boolean" },
          privacyNoticeUrl: { type: "string" },
          checks: { type: "object" },
          findings: { type: "array" },
          readabilityScore: { type: "number" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
    "analyze-text": {
      name: "analyze-text",
      description: "Analyze provided privacy notice text for GDPR Art. 12-14 compliance without crawling",
      inputSchema: {
        type: "object",
        required: ["text"],
        properties: {
          text: { type: "string", description: "Full text of the privacy notice" },
        },
      },
      outputSchema: {
        type: "object",
        properties: {
          checks: { type: "object" },
          findings: { type: "array" },
          readabilityScore: { type: "number" },
        },
      },
      idempotent: true,
      reversible: false,
      dryRunSupported: false,
    },
  };

  private initialized = false;

  async initialize(_config: PluginConfig): Promise<void> {
    this.initialized = true;
  }

  async execute(action: string, params: Record<string, unknown>): Promise<ActionResult> {
    this.ensureInitialized();

    switch (action) {
      case "crawl-privacy-notice":
        return this.crawlPrivacyNotice(params);
      case "analyze-text":
        return this.analyzeText(params);
      default:
        throw new Error(`Unknown action: ${action}`);
    }
  }

  async rollback(action: string): Promise<UndoFunction> {
    throw new Error(`${action} is not reversible — read-only operation`);
  }

  async discover(_config: PluginConfig): Promise<DiscoveryResult> {
    return { provider: "privacy-crawler", resources: [], scannedAt: new Date() };
  }

  async destroy(): Promise<void> {
    this.initialized = false;
  }

  // ── Crawl implementation ───────────────────────────────────────

  private async crawlPrivacyNotice(params: Record<string, unknown>): Promise<ActionResult> {
    const targetUrl = this.requireString(params, "targetUrl").replace(/\/+$/, "");

    try {
      let privacyText = "";
      let privacyUrl = "";

      for (const path of PRIVACY_PATHS) {
        try {
          const result = await this.fetchPage(`${targetUrl}${path}`);
          if (result.status === 200 && result.text.length > 500) {
            privacyText = result.text;
            privacyUrl = `${targetUrl}${path}`;
            break;
          }
        } catch {
          continue;
        }
      }

      if (!privacyText) {
        try {
          const homepage = await this.fetchPage(targetUrl);
          const privacyLink = this.extractPrivacyLink(homepage.text, targetUrl);
          if (privacyLink) {
            const result = await this.fetchPage(privacyLink);
            if (result.status === 200 && result.text.length > 500) {
              privacyText = result.text;
              privacyUrl = privacyLink;
            }
          }
        } catch { /* no privacy notice found */ }
      }

      if (!privacyText) {
        return {
          success: true,
          data: {
            privacyNoticeFound: false,
            privacyNoticeUrl: "",
            targetUrl,
            findings: [
              { severity: "critical", check: "TN-001", message: "No privacy notice found at any standard path" },
            ],
          },
        };
      }

      const analysis = this.analyzePrivacyText(privacyText);

      return {
        success: true,
        data: {
          privacyNoticeFound: true,
          privacyNoticeUrl: privacyUrl,
          contentLength: privacyText.length,
          ...analysis,
        },
      };
    } catch (err) {
      return {
        success: false,
        data: {
          error: "CrawlError",
          message: `Failed to crawl ${targetUrl}: ${(err as Error).message}`,
        },
      };
    }
  }

  private async analyzeText(params: Record<string, unknown>): Promise<ActionResult> {
    const text = this.requireString(params, "text");
    const analysis = this.analyzePrivacyText(text);

    return {
      success: true,
      data: analysis,
    };
  }

  // ── Analysis engine ────────────────────────────────────────────

  private analyzePrivacyText(text: string): Record<string, unknown> {
    const lower = text.toLowerCase();
    const findings: TransparencyFinding[] = [];
    const checks: Record<string, { pass: boolean; details: string }> = {};

    // TN-001: Privacy Notice Exists — already confirmed by reaching this point
    checks["TN-001"] = { pass: true, details: "Privacy notice found and accessible" };

    // TN-002: Controller Identity
    const hasCompanyName = /(?:ltd|llc|inc|gmbh|bv|ag|s\.?a\.?|s\.?r\.?l|limited|corporation|company)/i.test(text);
    const hasAddress = /(?:\d+\s+\w+\s+(?:street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln))|(?:postbus|postfach|p\.?o\.?\s*box)/i.test(text);
    const hasEmail = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(text);
    const hasPhone = /(?:\+?\d{1,3}[-.\s]?)?\(?\d{2,4}\)?[-.\s]?\d{3,4}[-.\s]?\d{3,4}/.test(text);
    const controllerIdentified = hasCompanyName && (hasAddress || hasEmail);
    checks["TN-002"] = { pass: controllerIdentified, details: `Company: ${hasCompanyName}, Address: ${hasAddress}, Email: ${hasEmail}, Phone: ${hasPhone}` };
    if (!controllerIdentified) {
      findings.push({ severity: "critical", check: "TN-002", message: "Controller identity not clearly disclosed (missing company name, address, or contact)" });
    }

    // TN-003: DPO Contact
    const hasDPO = /(?:data\s*protection\s*officer|dpo|datenschutzbeauftragter|délégué\s*à\s*la\s*protection)/i.test(text);
    checks["TN-003"] = { pass: hasDPO, details: hasDPO ? "DPO mention found" : "No DPO mention found" };
    if (!hasDPO) {
      findings.push({ severity: "high", check: "TN-003", message: "No Data Protection Officer contact found in privacy notice" });
    }

    // TN-006: Recipients Disclosed
    const hasRecipients = /(?:third\s*part(?:y|ies)|recipient|share\s*(?:your\s*)?(?:data|information)|disclose|transfer\s*to|service\s*provider)/i.test(text);
    checks["TN-006"] = { pass: hasRecipients, details: hasRecipients ? "Recipient/sharing section found" : "No recipient disclosure found" };
    if (!hasRecipients) {
      findings.push({ severity: "high", check: "TN-006", message: "Recipients or categories of recipients not disclosed" });
    }

    // TN-007: International Transfer
    const hasTransfer = /(?:international\s*transfer|third\s*countr|outside\s*(?:the\s*)?(?:eu|eea|european)|standard\s*contractual\s*clause|scc|adequacy\s*decision|binding\s*corporate\s*rules|bcr)/i.test(text);
    checks["TN-007"] = { pass: hasTransfer, details: hasTransfer ? "International transfer disclosure found" : "No international transfer disclosure" };
    if (!hasTransfer) {
      findings.push({ severity: "high", check: "TN-007", message: "International data transfers not disclosed" });
    }

    // TN-008: Retention Periods
    const hasRetention = /(?:retain|retention|stor(?:e|age|ed)\s*(?:for|period)|how\s*long|delet(?:e|ion)|keep\s*(?:your\s*)?data|data\s*(?:will\s*be\s*)?(?:kept|stored|maintained))/i.test(text);
    checks["TN-008"] = { pass: hasRetention, details: hasRetention ? "Retention period information found" : "No retention period information" };
    if (!hasRetention) {
      findings.push({ severity: "high", check: "TN-008", message: "Data retention periods not specified" });
    }

    // TN-009: Data Subject Rights
    const rights = {
      access: /(?:right\s*(?:of|to)\s*access|access\s*(?:your\s*)?(?:data|information)|subject\s*access)/i.test(text),
      rectification: /(?:rectif(?:y|ication)|correct(?:ion)?)/i.test(text),
      erasure: /(?:eras(?:e|ure)|delet(?:e|ion)|right\s*to\s*be\s*forgotten|forget)/i.test(text),
      restriction: /(?:restrict(?:ion)?|limit\s*processing)/i.test(text),
      portability: /(?:portability|port\s*(?:your\s*)?data|machine.readable|structured.*commonly.used)/i.test(text),
      objection: /(?:object(?:ion)?|opt.out)/i.test(text),
    };
    const rightsCovered = Object.values(rights).filter(Boolean).length;
    const allRightsCovered = rightsCovered >= 5;
    checks["TN-009"] = {
      pass: allRightsCovered,
      details: `Rights covered: ${rightsCovered}/6 — access: ${rights.access}, rectification: ${rights.rectification}, erasure: ${rights.erasure}, restriction: ${rights.restriction}, portability: ${rights.portability}, objection: ${rights.objection}`,
    };
    if (!allRightsCovered) {
      const missing = Object.entries(rights).filter(([, v]) => !v).map(([k]) => k);
      findings.push({ severity: "critical", check: "TN-009", message: `Missing data subject rights: ${missing.join(", ")}` });
    }

    // TN-010: Right to Withdraw Consent
    const hasWithdraw = /(?:withdraw\s*(?:your\s*)?consent|revoke\s*consent|unsubscribe|opt.out\s*(?:of\s*)?consent)/i.test(text);
    checks["TN-010"] = { pass: hasWithdraw, details: hasWithdraw ? "Consent withdrawal mechanism found" : "No consent withdrawal mention" };
    if (!hasWithdraw) {
      findings.push({ severity: "high", check: "TN-010", message: "Right to withdraw consent not stated" });
    }

    // TN-011: Right to Complain
    const hasComplaint = /(?:complaint|supervisory\s*authority|data\s*protection\s*authority|information\s*commissioner|aufsichtsbehörde|cnil|ico)/i.test(text);
    checks["TN-011"] = { pass: hasComplaint, details: hasComplaint ? "Supervisory authority complaint right found" : "No complaint right mention" };
    if (!hasComplaint) {
      findings.push({ severity: "high", check: "TN-011", message: "Right to lodge complaint with supervisory authority not stated" });
    }

    // TN-014: Readability
    const readabilityScore = this.calculateReadability(text);
    const isReadable = readabilityScore >= 40;
    checks["TN-014"] = { pass: isReadable, details: `Flesch-Kincaid readability score: ${readabilityScore}` };
    if (!isReadable) {
      findings.push({ severity: "high", check: "TN-014", message: `Privacy notice readability is poor (score: ${readabilityScore}/100, minimum: 40)` });
    }

    // TN-004: Processing Purposes (hybrid — keyword check only, AI evaluates completeness)
    const hasPurposes = /(?:purpose|legal\s*basis|lawful\s*basis|processing\s*activit|why\s*we\s*(?:collect|process|use))/i.test(text);
    checks["TN-004"] = { pass: hasPurposes, details: hasPurposes ? "Purpose/legal basis section found (AI evaluation recommended)" : "No purpose section found" };
    if (!hasPurposes) {
      findings.push({ severity: "critical", check: "TN-004", message: "Processing purposes and legal bases not stated" });
    }

    // TN-005: Legitimate Interest (hybrid)
    const hasLegitimateInterest = /(?:legitimate\s*interest|berechtigte\s*interessen|intérêt\s*légitime)/i.test(text);
    checks["TN-005"] = { pass: true, details: hasLegitimateInterest ? "Legitimate interest disclosure found" : "No legitimate interest mentioned (may not be applicable)" };

    // TN-012: Automated Decision-Making (hybrid)
    const hasAutomated = /(?:automat(?:ed|ic)\s*(?:decision|processing)|profiling|algorithm|machine\s*learning|ai\s*(?:processing|decision))/i.test(text);
    checks["TN-012"] = { pass: true, details: hasAutomated ? "Automated decision-making disclosure found (AI evaluation recommended)" : "No automated decision-making mention (may not be applicable)" };

    // TN-013: Indirect Collection (hybrid)
    const hasIndirect = /(?:obtain(?:ed)?\s*from|source\s*of\s*(?:your\s*)?data|collect(?:ed)?\s*from\s*third|categor(?:y|ies)\s*of\s*(?:personal\s*)?data)/i.test(text);
    checks["TN-013"] = { pass: true, details: hasIndirect ? "Indirect collection disclosure found" : "No indirect collection disclosure (may not be applicable)" };

    return {
      checks,
      findings,
      readabilityScore,
      totalChecks: Object.keys(checks).length,
      passed: Object.values(checks).filter((c) => c.pass).length,
      failed: Object.values(checks).filter((c) => !c.pass).length,
    };
  }

  // ── Readability scoring (simplified Flesch-Kincaid) ────────────

  private calculateReadability(text: string): number {
    const plainText = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const sentences = plainText.split(/[.!?]+/).filter((s) => s.trim().length > 0);
    const words = plainText.split(/\s+/).filter((w) => w.length > 0);

    if (sentences.length === 0 || words.length === 0) return 0;

    let totalSyllables = 0;
    for (const word of words) {
      totalSyllables += this.countSyllables(word);
    }

    const avgWordsPerSentence = words.length / sentences.length;
    const avgSyllablesPerWord = totalSyllables / words.length;

    const score = 206.835 - 1.015 * avgWordsPerSentence - 84.6 * avgSyllablesPerWord;
    return Math.max(0, Math.min(100, Math.round(score)));
  }

  private countSyllables(word: string): number {
    const w = word.toLowerCase().replace(/[^a-z]/g, "");
    if (w.length <= 2) return 1;

    let count = 0;
    const vowels = "aeiouy";
    let prevIsVowel = false;

    for (const char of w) {
      const isVowel = vowels.includes(char);
      if (isVowel && !prevIsVowel) count++;
      prevIsVowel = isVowel;
    }

    if (w.endsWith("e") && count > 1) count--;
    return Math.max(1, count);
  }

  // ── HTML helpers ───────────────────────────────────────────────

  private async fetchPage(url: string): Promise<CrawlResult> {
    const resp = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": "rot-balance-privacy-crawler/0.1.0 (GDPR Compliance Audit)",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
      redirect: "follow",
    });

    const html = await resp.text();
    const text = this.htmlToText(html);

    return {
      url,
      status: resp.status,
      contentLength: text.length,
      text,
    };
  }

  private htmlToText(html: string): string {
    return html
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
      .replace(/<nav[^>]*>[\s\S]*?<\/nav>/gi, "")
      .replace(/<header[^>]*>[\s\S]*?<\/header>/gi, "")
      .replace(/<footer[^>]*>[\s\S]*?<\/footer>/gi, "")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, " ")
      .trim();
  }

  private extractPrivacyLink(htmlText: string, baseUrl: string): string | null {
    const linkPatterns = [
      /href=["']([^"']*(?:privacy|datenschutz|privacypolicy)[^"']*)["']/gi,
    ];

    for (const pattern of linkPatterns) {
      const match = pattern.exec(htmlText);
      if (match?.[1]) {
        const href = match[1];
        if (href.startsWith("http")) return href;
        if (href.startsWith("/")) return `${baseUrl}${href}`;
        return `${baseUrl}/${href}`;
      }
    }

    return null;
  }

  // ── General helpers ────────────────────────────────────────────

  private ensureInitialized(): void {
    if (!this.initialized) {
      throw new Error("PrivacyCrawlerPlugin is not initialized. Call initialize() first.");
    }
  }

  private requireString(params: Record<string, unknown>, key: string): string {
    const value = params[key];
    if (typeof value !== "string" || value.length === 0) {
      throw new Error(`Missing required parameter: ${key}`);
    }
    return value;
  }
}
