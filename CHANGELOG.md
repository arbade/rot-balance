# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/), and this project adheres to [Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-05-25

### Added
- Core orchestration engine with 8-state FSM and transactional execution
- LIFO rollback engine with continue-on-failure
- Zero-knowledge security layer (SecretBox, AI output guard, metadata sanitizer)
- 12 AI engine adapters (Anthropic, OpenAI, Ollama, Google, Bedrock, Azure, Mistral, Cohere, DeepSeek, Groq, xAI, OpenRouter)
- 8 SaaS plugins with 99 actions (AWS, GitHub, Slack, Kubernetes, GCP, Azure, Jira, Linear)
- CLI with 6 commands (init, discover, plan, apply, status, rollback)
- Interactive setup wizard with @clack/prompts
- Workflow templates (key-rotation, secret-sync)
- 852 tests across 22 packages
- CI/CD pipeline (GitHub Actions, Node.js 20/22)
