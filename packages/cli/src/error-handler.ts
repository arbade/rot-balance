import {
	ActionNotDeclaredError,
	LockAcquisitionError,
	PluginNotFoundError,
	PolicyViolationError,
	SecretLeakageError,
} from "@rot-balance/core";
import chalk from "chalk";

export function handleError(err: unknown): never {
	const error = err instanceof Error ? err : new Error(String(err));

	if (error instanceof PolicyViolationError) {
		console.error(chalk.red.bold("\n  Policy violation:"), error.message);
		console.error(
			chalk.dim("  Check your execution policy in rot-balance.config.yaml"),
		);
	} else if (error instanceof LockAcquisitionError) {
		console.error(chalk.red.bold("\n  Lock conflict:"), error.message);
		console.error(
			chalk.dim(
				"  Another rot-balance process may be running. Check `rot-balance status`.",
			),
		);
	} else if (error instanceof PluginNotFoundError) {
		console.error(chalk.red.bold("\n  Plugin not found:"), error.message);
		console.error(
			chalk.dim("  Ensure the plugin is listed in rot-balance.config.yaml"),
		);
	} else if (error instanceof ActionNotDeclaredError) {
		console.error(chalk.red.bold("\n  Unknown action:"), error.message);
	} else if (error instanceof SecretLeakageError) {
		console.error(
			chalk.red.bold("\n  SECURITY: Secret leakage detected!"),
			error.message,
		);
		console.error(
			chalk.dim("  This is a critical security issue. No data was sent."),
		);
	} else if (error.message.includes("Config file not found")) {
		console.error(chalk.yellow("\n  No configuration found."));
		console.error(
			chalk.dim("  Run `rot-balance init` to create rot-balance.config.yaml"),
		);
	} else if (error.message.includes("Missing environment variables")) {
		console.error(chalk.red.bold("\n  Missing credentials:"), error.message);
		console.error(
			chalk.dim(
				"  Set the required environment variables in your .env file or shell.",
			),
		);
	} else {
		console.error(chalk.red.bold("\n  Error:"), error.message);
	}

	process.exit(1);
}
