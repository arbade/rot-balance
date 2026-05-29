import { Checkpointer } from "@rot-balance/core";
import chalk from "chalk";
import { renderExecutionSummary } from "../ui/table.js";

export async function handleStatus(): Promise<void> {
	const checkpointer = new Checkpointer();
	const state = checkpointer.load();

	if (!state) {
		console.log(chalk.dim("\n  No active or previous execution found."));
		console.log(
			chalk.dim("  Run `rot-balance apply` to execute a workflow.\n"),
		);
		return;
	}

	console.log(renderExecutionSummary(state));
}
