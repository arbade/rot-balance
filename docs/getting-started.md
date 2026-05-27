# Getting Started with rot-balance

This guide walks through installing rot-balance, configuring it for your environment, and running your first orchestrated workflow.

## Prerequisites

- Node.js 20 or later
- API credentials for at least one cloud provider or SaaS platform (AWS, GitHub, Slack, etc.)
- An API key for at least one AI engine (Anthropic, OpenAI, etc.) if you want AI-generated plans

## 1. Install

Install rot-balance globally:

```bash
npm install -g rot-balance
```

Verify the installation:

```bash
rot-balance --version
```

```
0.1.0
```

## 2. Initialize

The `init` command creates a `rot-balance.config.yaml` file in the current directory.

### Interactive mode

Run the wizard and follow the prompts:

```bash
rot-balance init
```

```
rot-balance init

? Select plugins to enable:
  [x] aws
  [x] github
  [ ] slack
  [ ] kubernetes
  [ ] gcp
  [ ] azure
  [ ] jira
  [ ] linear

? Select AI engine: anthropic
? Model: claude-sonnet-4-20250514
? Configure a fallback AI engine? Yes
? Fallback engine: openai
? Fallback model: gpt-4o

Created rot-balance.config.yaml
Set the following environment variables before running commands:
  AWS_ACCESS_KEY_ID
  AWS_SECRET_ACCESS_KEY
  GITHUB_TOKEN
  ANTHROPIC_API_KEY
  OPENAI_API_KEY
```

### Non-interactive mode

Pass flags directly, useful in CI/CD or scripted setups:

```bash
rot-balance init --yes --plugins aws,github --engine anthropic
```

```
Created rot-balance.config.yaml with defaults
  Plugins: aws, github
  Engine:  anthropic (claude-sonnet-4-20250514)
```

## 3. Set Environment Variables

rot-balance never stores raw secrets in config files. The generated `rot-balance.config.yaml` uses `$ENV_VAR` references that are resolved at runtime.

Here is an example config:

```yaml
version: "1"
ai:
  engine: anthropic
  model: claude-sonnet-4-20250514
  fallback:
    engine: openai
    model: gpt-4o
plugins:
  aws:
    credentials:
      accessKeyId: $AWS_ACCESS_KEY_ID
      secretAccessKey: $AWS_SECRET_ACCESS_KEY
    options:
      region: us-east-1
  github:
    credentials:
      token: $GITHUB_TOKEN
policy:
  maxSteps: 20
  requireApproval: true
  requireDryRun: true
  allowedPlugins:
    - aws
    - github
```

Set the required environment variables. The simplest approach is a `.env` file in the same directory:

```bash
# .env
AWS_ACCESS_KEY_ID=AKIA...
AWS_SECRET_ACCESS_KEY=wJalr...
GITHUB_TOKEN=ghp_...
ANTHROPIC_API_KEY=sk-ant-...
OPENAI_API_KEY=sk-...
```

Or export them in your shell:

```bash
export AWS_ACCESS_KEY_ID="AKIA..."
export AWS_SECRET_ACCESS_KEY="wJalr..."
export GITHUB_TOKEN="ghp_..."
export ANTHROPIC_API_KEY="sk-ant-..."
```

If any required variables are missing, rot-balance will tell you which ones:

```
Error: Missing environment variables: AWS_SECRET_ACCESS_KEY, GITHUB_TOKEN
Set them in your .env file or shell environment.
```

## 4. Discover Resources

The `discover` command scans your configured providers and builds an inventory of resources -- repositories, secrets, service accounts, keys, and more. No secrets are exposed in the output; only metadata is returned.

```bash
rot-balance discover
```

```
Scanning configured providers...

aws
  IAM Users:           12
  Access Keys:         18 (7 older than 90 days)
  Secrets Manager:      4
  SSM Parameters:      31

github
  Repositories:        24 (8 personal, 16 org)
  Actions Secrets:     37
  Organizations:        2
  Teams:                5

Scanned 2 providers, found 131 resources.
```

Scan specific providers:

```bash
rot-balance discover --providers aws,github
```

Export as JSON for use in later commands:

```bash
rot-balance discover --json --output inventory.json
```

```json
{
  "providers": [
    {
      "provider": "aws",
      "resources": [
        {
          "id": "AIDAEXAMPLE12345",
          "type": "iam-user",
          "name": "deploy-bot",
          "metadata": {
            "arn": "arn:aws:iam::123456789012:user/deploy-bot",
            "createdAt": "2024-03-15T10:00:00Z"
          }
        }
      ],
      "scannedAt": "2026-05-25T14:30:00Z"
    }
  ]
}
```

## 5. Create a Plan

Plans define the sequence of steps rot-balance will execute. You can create plans from built-in templates or let AI generate them.

### Template-based plan

```bash
rot-balance plan --template key-rotation
```

```
Using template: key-rotation

Generated plan (5 steps):
  1. aws/discover-access-keys     Scan for IAM access keys older than 90 days
  2. aws/create-access-key        Create new access key for each user
  3. github/update-secret          Update GitHub Actions secrets with new keys
  4. aws/test-access-key           Verify new keys work
  5. aws/delete-access-key         Delete old keys

Plan saved to: .rot-balance/plans/plan-2026-05-25T143022Z.json
```

### AI-generated plan

```bash
rot-balance plan --goal "Rotate all AWS IAM keys older than 90 days and update GitHub secrets"
```

```
Generating plan with anthropic (claude-sonnet-4-20250514)...

AI-generated plan (6 steps):
  1. aws/list-access-keys         List all IAM user access keys
  2. aws/create-access-key        Create replacement keys for stale ones
  3. github/update-secret          Push new keys to GitHub Actions secrets
  4. aws/test-access-key           Validate the new keys via STS GetCallerIdentity
  5. aws/disable-access-key        Disable the old keys (grace period)
  6. aws/delete-access-key         Delete the disabled keys

On error: rollback (all completed steps will be reversed)

Plan saved to: .rot-balance/plans/plan-2026-05-25T143522Z.json
```

You can feed a discovery inventory into the plan for richer context:

```bash
rot-balance plan --goal "Rotate stale keys" --inventory inventory.json
```

### Viewing the plan as JSON

```bash
rot-balance plan --template key-rotation --json
```

The JSON plan follows the `WorkflowDefinition` schema:

```json
{
  "id": "key-rotation-2026-05-25",
  "name": "Key Rotation",
  "version": "1",
  "ai": {
    "engine": "anthropic",
    "model": "claude-sonnet-4-20250514"
  },
  "steps": [
    {
      "sequence": 1,
      "name": "discover-access-keys",
      "plugin": "aws",
      "action": "list-access-keys",
      "parameters": {
        "maxAge": { "type": "literal", "value": 90 }
      }
    }
  ],
  "onError": "rollback"
}
```

## 6. Execute

### Dry run first

Always validate before executing. The dry run checks permissions, verifies plugin availability, and validates parameters without making any changes:

```bash
rot-balance apply --dry-run
```

```
Dry run for plan: key-rotation-2026-05-25 (5 steps)

  Step 1  aws/list-access-keys
          Can execute: yes
          Permissions: iam:ListAccessKeys (allowed)

  Step 2  aws/create-access-key
          Can execute: yes
          Permissions: iam:CreateAccessKey (allowed)

  Step 3  github/update-secret
          Can execute: yes
          Permissions: repo (allowed)

  Step 4  aws/test-access-key
          Can execute: yes
          Permissions: sts:GetCallerIdentity (allowed)

  Step 5  aws/delete-access-key
          Can execute: yes
          Permissions: iam:DeleteAccessKey (allowed)

Dry run passed. All 5 steps can execute.
```

### Execute for real

```bash
rot-balance apply
```

```
Executing plan: key-rotation-2026-05-25 (5 steps)
On error: rollback

  Step 1/5  aws/list-access-keys ..................... done (1.2s)
            Found 3 keys older than 90 days
  Step 2/5  aws/create-access-key .................... done (0.8s)
            Created 3 new access keys
  Step 3/5  github/update-secret ..................... done (2.1s)
            Updated 3 secrets in 2 repositories
  Step 4/5  aws/test-access-key ...................... done (0.5s)
            All 3 new keys validated
  Step 5/5  aws/delete-access-key .................... done (0.6s)
            Deleted 3 old keys

Completed 5/5 steps in 5.2s
Run ID: run-a1b2c3d4
```

For CI/CD pipelines, skip the interactive approval prompt:

```bash
rot-balance apply --auto-approve --json
```

### Loading a specific plan

```bash
rot-balance apply --plan .rot-balance/plans/plan-2026-05-25T143022Z.json
```

## 7. Check Status

View the state of the most recent run:

```bash
rot-balance status
```

```
Run: run-a1b2c3d4
Plan: key-rotation-2026-05-25
Status: completed

  Step 1  aws/list-access-keys       completed   1.2s
  Step 2  aws/create-access-key      completed   0.8s
  Step 3  github/update-secret       completed   2.1s
  Step 4  aws/test-access-key        completed   0.5s
  Step 5  aws/delete-access-key      completed   0.6s

Completed at 2026-05-25T14:35:27Z (5.2s total)
```

If a run failed, the status shows where it stopped and what was rolled back:

```
Run: run-e5f6g7h8
Plan: secret-sync-2026-05-25
Status: rolled_back

  Step 1  aws/read-secret            completed   0.4s
  Step 2  gcp/create-secret          completed   1.1s
  Step 3  azure/set-key-vault        failed      0.3s
          Error: Forbidden -- insufficient permissions for set-key-vault

Rollback:
  Step 2  gcp/create-secret          rolled back (deleted)
  Step 1  aws/read-secret            rolled back (no-op, read-only)

Rolled back 2/2 steps cleanly.
```

## 8. Rollback

If you need to manually undo a completed run, use the `rollback` command. It reverses steps in LIFO (last-in, first-out) order, just like a database transaction rollback.

```bash
rot-balance rollback
```

```
Rolling back run: run-a1b2c3d4 (5 steps)

This will undo the following steps in reverse order:
  5. aws/delete-access-key     (irreversible -- will be skipped)
  4. aws/test-access-key       (no-op -- read-only)
  3. github/update-secret      (will restore previous secret values)
  2. aws/create-access-key     (will delete the new keys)
  1. aws/list-access-keys      (no-op -- read-only)

? Proceed with rollback? Yes

  Step 5  aws/delete-access-key ..................... skipped (irreversible)
  Step 4  aws/test-access-key ....................... skipped (read-only)
  Step 3  github/update-secret ...................... rolled back
  Step 2  aws/create-access-key ..................... rolled back
  Step 1  aws/list-access-keys ...................... skipped (read-only)

Rollback complete. 2 steps reversed, 3 skipped.
```

Skip the confirmation prompt:

```bash
rot-balance rollback --auto-approve
```

Rollback a specific run by ID:

```bash
rot-balance rollback --run-id run-e5f6g7h8
```

## Next Steps

- Read the [Plugin Guide](./plugin-guide.md) to build custom plugins
- Explore the `policy` section in `rot-balance.config.yaml` to set execution constraints (max steps, allowed plugins, approval gates)
- Use `--json` flags on any command for machine-readable output in CI/CD pipelines
