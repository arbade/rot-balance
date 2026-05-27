# rot-balance Workflow Examples

Example workflow definitions demonstrating rot-balance's multi-plugin orchestration, parameter chaining, and transactional rollback capabilities.

## Examples

| File | Description |
|------|-------------|
| [key-rotation.yaml](key-rotation.yaml) | Rotate AWS IAM access keys, propagate new credentials to GitHub Actions and Kubernetes secrets, restart the deployment, and notify Slack. |
| [incident-response.yaml](incident-response.yaml) | Automated incident response: create a Jira ticket, alert Slack on-call, scale up a Kubernetes deployment, and create a GitHub tracking issue. |
| [release-management.yaml](release-management.yaml) | End-to-end release orchestration across GitHub (branch + PR), Jira (sprint + checklist), Linear (tracking issue), and Slack notification. |
| [multi-cloud-secret-sync.yaml](multi-cloud-secret-sync.yaml) | Fetch a secret from AWS Secrets Manager and sync it to GCP Secret Manager, Azure Key Vault, Kubernetes, and GitHub Actions secrets. |

## Workflow Format

All examples use the `WorkflowDefinition` YAML format:

```yaml
name: workflow-name
description: What the workflow does
version: "1.0.0"
onError: rollback | halt | continue

steps:
  - sequence: 1
    plugin: <plugin-name>
    action: <action-name>
    name: human-readable-step-name
    dependsOn:           # optional — list of step sequences that must complete first
      - <sequence-number>
    parameters:
      paramName:
        type: literal    # inline value
        value: "..."
      paramName:
        type: env        # read from environment variable
        value: ENV_VAR
      paramName:
        type: reference  # chain output from a previous step
        stepSequence: 1
        field: fieldName
```

## Available Plugins

| Plugin | Description |
|--------|-------------|
| `aws` | IAM keys, Secrets Manager, Parameter Store, Lambda, IAM roles |
| `github` | Secrets, issues, PRs, branches, releases, workflows, repo settings |
| `slack` | Messages, reactions, files, channels, topics, users |
| `kubernetes` | Secrets, ConfigMaps, deployments, namespaces, labels, rollouts |
| `gcp` | Service account keys, Secret Manager, Cloud Run, Pub/Sub, IAM |
| `azure` | App secrets, Key Vault, role assignments, resource groups, managed identities |
| `jira` | Issues, transitions, sprints, epics, watchers, search |
| `linear` | Issues, projects, cycles, labels, search, archiving |

## Running an Example

```bash
# Set required environment variables (see the comment block at the top of each file)
export AWS_REGION=us-east-1
export IAM_USERNAME=my-service-account
# ... etc.

# Execute the workflow
rot-balance run key-rotation.yaml
```
