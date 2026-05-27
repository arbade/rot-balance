# Security Policy

## Supported Versions

| Version | Supported          |
| ------- | ------------------ |
| 0.x     | Yes                |

Only the latest release in the 0.x series receives security fixes. Once 1.0 is released, this table will be updated with a formal support window.

## Reporting a Vulnerability

**Do NOT open a public GitHub issue for security vulnerabilities.**

Instead, report vulnerabilities by email:

- **Primary:** security@rot-balance.dev
- **Fallback:** ardabthn@gmail.com

Include the following in your report:

1. Description of the vulnerability
2. Steps to reproduce
3. Affected package(s) and version(s)
4. Potential impact assessment
5. Suggested fix, if any

## Response SLA

- **Acknowledgment:** within 48 hours of receipt
- **Critical vulnerabilities:** fix released within 7 days
- **Non-critical vulnerabilities:** triaged and scheduled within 14 days

You will be credited in the advisory unless you request otherwise.

## Security Design Principles

rot-balance is built around a zero-knowledge security model:

- **SecretBox wrapping:** All secrets are wrapped in a SecretBox that prevents accidental logging, serialization, or exposure. Raw secret values are never accessible outside the security layer.
- **AI output guard:** Responses from AI engines are scanned and sanitized before being passed downstream. Secrets that appear in model output are redacted automatically.
- **Metadata sanitizer:** Workflow metadata and execution logs are stripped of sensitive data before storage or transmission.
- **Environment variable references only:** Configuration files reference secrets via environment variable names, never via literal values. Secrets are resolved at runtime within the security boundary.
- **Secrets never reach AI:** The orchestration engine ensures that secret material is never included in prompts, tool calls, or any data sent to AI model providers.

## Disclosure Policy

We follow coordinated disclosure. Once a fix is available, we will:

1. Release a patched version
2. Publish a security advisory on GitHub
3. Credit the reporter (unless anonymity is requested)

We ask that reporters allow up to 90 days before public disclosure to give users time to upgrade.
