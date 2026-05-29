#!/usr/bin/env bash
set -euo pipefail

# rot-balance npm publish script
# Usage: ./scripts/publish.sh [--dry-run]

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

DRY_RUN=""
if [[ "${1:-}" == "--dry-run" ]]; then
  DRY_RUN="--dry-run"
  echo "DRY RUN MODE — nothing will be published"
fi

echo "Building all packages..."
cd "$ROOT_DIR" && pnpm run build

echo ""
echo "Publishing packages in dependency order..."

publish_pkg() {
  local dir="$1"
  local label="$2"
  echo "→ $label"
  pnpm publish --access public --no-git-checks $DRY_RUN -C "$ROOT_DIR/packages/$dir"
}

# 1. Core (no internal deps)
publish_pkg core "@rot-balance/core"

# 2. AI adapters (depend on core)
for pkg in ai-anthropic ai-azure ai-bedrock ai-cli-bridge ai-cohere ai-deepseek ai-google ai-groq ai-mistral ai-ollama ai-openai ai-openrouter ai-xai; do
  publish_pkg "$pkg" "@rot-balance/$pkg"
done

# 3. Plugins (depend on core)
for pkg in plugin-aws plugin-azure plugin-bitbucket plugin-gcp plugin-github plugin-gitlab plugin-jira plugin-kubernetes plugin-linear plugin-privacy-crawler plugin-slack; do
  publish_pkg "$pkg" "@rot-balance/$pkg"
done

# 4. MCP server (depends on core + plugins)
publish_pkg mcp-server "@rot-balance/mcp-server"

# 5. CLI (depends on everything)
publish_pkg cli "rot-balance"

echo ""
echo "All 27 packages published successfully!"
