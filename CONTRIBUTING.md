# Contributing to rot-balance

Thank you for your interest in contributing to rot-balance. This guide covers everything you need to get started.

## Prerequisites

- Node.js 20 or later
- pnpm 9 or later
- Git

## Getting Started

```bash
git clone https://github.com/arbade/rot-balance.git
cd rot-balance
pnpm install
pnpm run build
pnpm run test
```

All 22 packages should build cleanly and all 852 tests should pass before you begin making changes.

## Branch Naming

Create branches from `main` using the following conventions:

- `feature/short-description` -- new functionality
- `fix/short-description` -- bug fixes
- `docs/short-description` -- documentation only
- `refactor/short-description` -- code restructuring without behavior changes

## Commit Convention

This project follows [Conventional Commits](https://www.conventionalcommits.org/). Every commit message must use the format:

```
<type>(<scope>): <description>
```

Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`.

Scope should reference the affected package (e.g., `core`, `cli`, `plugin-aws`, `adapter-anthropic`).

Examples:

```
feat(core): add retry policy to orchestration engine
fix(plugin-github): handle rate-limit response correctly
docs(cli): update init command usage
```

## Pull Request Requirements

Before opening a PR, ensure:

1. All tests pass: `pnpm run test`
2. No linting errors: `pnpm run lint`
3. Build succeeds: `pnpm run build`
4. New code includes tests with meaningful coverage
5. The PR description clearly explains what changed and why

PRs are squash-merged into `main`.

## Adding a New Plugin

Plugins provide integrations with external SaaS services. See [docs/plugin-guide.md](docs/plugin-guide.md) for the full walkthrough, including:

- Package scaffolding and naming conventions
- Implementing the plugin interface
- Defining actions and their rollback counterparts
- Writing integration tests with mocked endpoints
- Registering the plugin in the discovery system

## Adding a New AI Adapter

AI adapters follow a similar pattern to plugins. Each adapter implements the engine interface and handles provider-specific authentication, request formatting, and response parsing. Refer to an existing adapter (e.g., `packages/adapter-anthropic`) as a reference and follow the same structure:

1. Create the package under `packages/adapter-<provider>`
2. Implement the adapter interface from `@rot-balance/core`
3. Add unit tests covering all public methods
4. Register the adapter in the engine registry

## Code Style

- **Formatter/Linter:** [Biome](https://biomejs.dev/) handles both formatting and linting. Run `pnpm run lint` to check and `pnpm run lint:fix` to auto-fix.
- **TypeScript:** Strict mode is enabled project-wide. No `any` types without justification. All public APIs must have explicit type annotations.
- **No emojis** in code, comments, commit messages, or documentation.

## Questions

If you have questions about contributing, open a [Discussion](https://github.com/arbade/rot-balance/discussions) or reach out to the maintainer at ardabthn@gmail.com.
