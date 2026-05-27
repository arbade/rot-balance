FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@9 --activate
WORKDIR /app

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/core/package.json packages/core/package.json
COPY packages/cli/package.json packages/cli/package.json
COPY packages/plugin-aws/package.json packages/plugin-aws/package.json
COPY packages/plugin-azure/package.json packages/plugin-azure/package.json
COPY packages/plugin-gcp/package.json packages/plugin-gcp/package.json
COPY packages/plugin-github/package.json packages/plugin-github/package.json
COPY packages/plugin-gitlab/package.json packages/plugin-gitlab/package.json
COPY packages/plugin-bitbucket/package.json packages/plugin-bitbucket/package.json
COPY packages/plugin-jira/package.json packages/plugin-jira/package.json
COPY packages/plugin-kubernetes/package.json packages/plugin-kubernetes/package.json
COPY packages/plugin-linear/package.json packages/plugin-linear/package.json
COPY packages/plugin-slack/package.json packages/plugin-slack/package.json
COPY packages/plugin-privacy-crawler/package.json packages/plugin-privacy-crawler/package.json
COPY packages/ai-anthropic/package.json packages/ai-anthropic/package.json
COPY packages/ai-azure/package.json packages/ai-azure/package.json
COPY packages/ai-bedrock/package.json packages/ai-bedrock/package.json
COPY packages/ai-cli-bridge/package.json packages/ai-cli-bridge/package.json
COPY packages/ai-cohere/package.json packages/ai-cohere/package.json
COPY packages/ai-deepseek/package.json packages/ai-deepseek/package.json
COPY packages/ai-google/package.json packages/ai-google/package.json
COPY packages/ai-groq/package.json packages/ai-groq/package.json
COPY packages/ai-mistral/package.json packages/ai-mistral/package.json
COPY packages/ai-ollama/package.json packages/ai-ollama/package.json
COPY packages/ai-openai/package.json packages/ai-openai/package.json
COPY packages/ai-openrouter/package.json packages/ai-openrouter/package.json
COPY packages/ai-xai/package.json packages/ai-xai/package.json
COPY packages/mcp-server/package.json packages/mcp-server/package.json
RUN pnpm install --frozen-lockfile --prod=false

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/packages/*/node_modules ./packages/
COPY . .
RUN pnpm install --frozen-lockfile --offline && pnpm run build

FROM base AS production
RUN addgroup -g 1001 -S rotbalance && adduser -S rotbalance -u 1001
COPY --from=build --chown=rotbalance:rotbalance /app/packages/cli/dist ./packages/cli/dist
COPY --from=build --chown=rotbalance:rotbalance /app/packages/core/dist ./packages/core/dist
COPY --from=build --chown=rotbalance:rotbalance /app/packages/plugin-aws/dist ./packages/plugin-aws/dist
COPY --from=build --chown=rotbalance:rotbalance /app/packages/plugin-github/dist ./packages/plugin-github/dist
COPY --from=build --chown=rotbalance:rotbalance /app/packages/plugin-gitlab/dist ./packages/plugin-gitlab/dist
COPY --from=build --chown=rotbalance:rotbalance /app/packages/plugin-bitbucket/dist ./packages/plugin-bitbucket/dist
COPY --from=build --chown=rotbalance:rotbalance /app/packages/plugin-privacy-crawler/dist ./packages/plugin-privacy-crawler/dist
COPY --from=build --chown=rotbalance:rotbalance /app/node_modules ./node_modules
COPY --from=build --chown=rotbalance:rotbalance /app/package.json ./package.json
COPY --from=build --chown=rotbalance:rotbalance /app/pnpm-workspace.yaml ./pnpm-workspace.yaml
COPY --from=build --chown=rotbalance:rotbalance /app/packages/*/package.json ./packages/
COPY --from=build --chown=rotbalance:rotbalance /app/.rot-balance ./.rot-balance

USER rotbalance
ENV NODE_ENV=production
ENTRYPOINT ["node", "packages/cli/dist/bin.js"]
