import * as p from "@clack/prompts";
import { AI_REGISTRY, PLUGIN_REGISTRY } from "../loader.js";

// ── Plugin descriptions ───────────────────────────────────────────

const PLUGIN_DESCRIPTIONS: Record<string, string> = {
	aws: "AWS IAM — key rotation, Secrets Manager, SSM, Lambda, STS, security posture scan",
	github:
		"GitHub — secrets, issues, PRs, branches, workflows, releases, app secrets",
	slack: "Slack — messaging, channels, reactions, files, users",
	kubernetes: "Kubernetes — secrets, configmaps, deployments, pods, namespaces",
	gcp: "GCP — service account keys, Secret Manager, Cloud Run, Pub/Sub",
	azure: "Azure — app secrets, Key Vault, RBAC, resource groups, identity",
	jira: "Jira — issues, sprints, epics, JQL search, watchers",
	linear: "Linear — issues, projects, cycles, labels, search",
	bitbucket:
		"Bitbucket — pipeline/workspace/deployment variables, branch restrictions, security scan",
	gitlab:
		"GitLab — CI/CD variables (project/group), protected branches, security scan",
	"privacy-crawler":
		"Privacy Crawler — crawl & analyze GDPR Art. 12-14 privacy notices",
};

const AI_DESCRIPTIONS: Record<string, string> = {
	anthropic: "Anthropic — Claude Opus, Sonnet, Haiku",
	openai: "OpenAI — GPT-4o, GPT-4.1, o3, o4-mini",
	ollama: "Ollama — local models (Llama, Mistral, DeepSeek, etc.)",
	google: "Google — Gemini 2.5 Pro, Flash",
	bedrock: "AWS Bedrock — Claude, Titan, Llama via AWS",
	azure: "Azure OpenAI — GPT-4o, Phi-4 via Azure",
	mistral: "Mistral AI — Mistral Large, Medium, Small",
	cohere: "Cohere — Command R+, Command R",
	deepseek: "DeepSeek — DeepSeek Chat, Reasoner",
	groq: "Groq — ultra-fast inference (Llama, Mixtral)",
	xai: "xAI — Grok models",
	openrouter: "OpenRouter — 300+ models via unified API",
};

// ── Credential field maps ─────────────────────────────────────────

export interface CredentialField {
	field: string;
	envVar: string;
	label: string;
	secret: boolean;
}

export const PLUGIN_CREDENTIALS: Record<string, CredentialField[]> = {
	aws: [
		{
			field: "accessKeyId",
			envVar: "AWS_ACCESS_KEY_ID",
			label: "AWS Access Key ID",
			secret: false,
		},
		{
			field: "secretAccessKey",
			envVar: "AWS_SECRET_ACCESS_KEY",
			label: "AWS Secret Access Key",
			secret: true,
		},
	],
	github: [
		{
			field: "token",
			envVar: "GITHUB_TOKEN",
			label: "GitHub Personal Access Token",
			secret: true,
		},
	],
	slack: [
		{
			field: "token",
			envVar: "SLACK_TOKEN",
			label: "Slack Bot Token",
			secret: true,
		},
	],
	kubernetes: [],
	gcp: [
		{
			field: "projectId",
			envVar: "GOOGLE_CLOUD_PROJECT",
			label: "GCP Project ID",
			secret: false,
		},
	],
	azure: [
		{
			field: "tenantId",
			envVar: "AZURE_TENANT_ID",
			label: "Azure Tenant ID",
			secret: false,
		},
		{
			field: "clientId",
			envVar: "AZURE_CLIENT_ID",
			label: "Azure Client ID",
			secret: false,
		},
		{
			field: "clientSecret",
			envVar: "AZURE_CLIENT_SECRET",
			label: "Azure Client Secret",
			secret: true,
		},
		{
			field: "subscriptionId",
			envVar: "AZURE_SUBSCRIPTION_ID",
			label: "Azure Subscription ID",
			secret: false,
		},
	],
	jira: [
		{
			field: "host",
			envVar: "JIRA_HOST",
			label: "Jira Host URL",
			secret: false,
		},
		{
			field: "email",
			envVar: "JIRA_EMAIL",
			label: "Jira Email",
			secret: false,
		},
		{
			field: "apiToken",
			envVar: "JIRA_API_TOKEN",
			label: "Jira API Token",
			secret: true,
		},
	],
	linear: [
		{
			field: "apiKey",
			envVar: "LINEAR_API_KEY",
			label: "Linear API Key",
			secret: true,
		},
	],
	bitbucket: [
		{
			field: "username",
			envVar: "BITBUCKET_USERNAME",
			label: "Bitbucket Username",
			secret: false,
		},
		{
			field: "appPassword",
			envVar: "BITBUCKET_APP_PASSWORD",
			label: "Bitbucket App Password",
			secret: true,
		},
	],
	gitlab: [
		{
			field: "token",
			envVar: "GITLAB_TOKEN",
			label: "GitLab Personal Access Token",
			secret: true,
		},
	],
	"privacy-crawler": [],
};

export const AI_ENV_VARS: Record<string, string | null> = {
	anthropic: "ANTHROPIC_API_KEY",
	openai: "OPENAI_API_KEY",
	ollama: null,
	google: "GOOGLE_API_KEY",
	bedrock: null,
	azure: "AZURE_OPENAI_API_KEY",
	mistral: "MISTRAL_API_KEY",
	cohere: "COHERE_API_KEY",
	deepseek: "DEEPSEEK_API_KEY",
	groq: "GROQ_API_KEY",
	xai: "XAI_API_KEY",
	openrouter: "OPENROUTER_API_KEY",
	"cli-bridge": null,
};

// ── Prompt functions ──────────────────────────────────────────────

export async function promptPluginSelection(): Promise<string[]> {
	const result = await p.multiselect({
		message: "Which SaaS plugins do you want to enable?",
		options: Object.keys(PLUGIN_REGISTRY).map((name) => ({
			value: name,
			label: name,
			hint: PLUGIN_DESCRIPTIONS[name] ?? "",
		})),
		required: true,
	});

	if (p.isCancel(result)) {
		p.cancel("Setup cancelled.");
		process.exit(0);
	}

	return result as string[];
}

export async function promptAIEngineSelection(): Promise<string> {
	const result = await p.select({
		message: "Which AI engine do you want to use?",
		options: Object.keys(AI_REGISTRY).map((name) => ({
			value: name,
			label: name,
			hint: AI_DESCRIPTIONS[name] ?? "",
		})),
	});

	if (p.isCancel(result)) {
		p.cancel("Setup cancelled.");
		process.exit(0);
	}

	return result as string;
}

export async function promptConfirmation(message: string): Promise<boolean> {
	const result = await p.confirm({ message });

	if (p.isCancel(result)) {
		p.cancel("Operation cancelled.");
		process.exit(0);
	}

	return result;
}

export async function promptGoal(): Promise<string> {
	const result = await p.text({
		message: "What do you want to accomplish?",
		placeholder: "e.g., Rotate AWS access keys and update GitHub secrets",
		validate: (value) => {
			if (!value || !value.trim()) return "Please describe your goal";
		},
	});

	if (p.isCancel(result)) {
		p.cancel("Operation cancelled.");
		process.exit(0);
	}

	return result as string;
}
