import { writeFileSync } from "node:fs";
import chalk from "chalk";
import type { SanitizedResource, DiscoveryResult } from "@rot-balance/core";
import { loadConfig } from "../config.js";
import { loadPlugin } from "../loader.js";
import { withSpinner } from "../ui/spinner.js";
import { renderResourceTable } from "../ui/table.js";
import { handleError } from "../error-handler.js";

export interface DiscoverArgs {
  providers?: string[];
  output?: string;
  json?: boolean;
}

export async function handleDiscover(argv: DiscoverArgs): Promise<void> {
  try {
    const config = loadConfig();
    const configuredPlugins = Object.keys(config.plugins);

    const targetPlugins = argv.providers && argv.providers.length > 0
      ? argv.providers.filter((p) => configuredPlugins.includes(p))
      : configuredPlugins;

    if (targetPlugins.length === 0) {
      console.error(chalk.yellow("\n  No matching plugins found in configuration."));
      console.error(chalk.dim(`  Configured: ${configuredPlugins.join(", ")}`));
      process.exit(1);
    }

    const allResults: DiscoveryResult[] = [];
    const allResources: SanitizedResource[] = [];

    for (const pluginName of targetPlugins) {
      const pluginConfig = config.plugins[pluginName];

      try {
        const plugin = await withSpinner(
          `Loading ${pluginName} plugin...`,
          () => loadPlugin(pluginName, pluginConfig),
        );

        if (!plugin.discover) {
          if (!argv.json) {
            console.log(chalk.dim(`  ${pluginName}: no discover() method, skipping`));
          }
          if (plugin.destroy) await plugin.destroy();
          continue;
        }

        const result = await withSpinner(
          `Discovering ${pluginName} resources...`,
          () => plugin.discover!(pluginConfig),
        );

        allResults.push(result);
        allResources.push(...result.resources);

        if (plugin.destroy) await plugin.destroy();
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (!argv.json) {
          console.error(chalk.red(`  ${pluginName}: ${message}`));
        }
      }
    }

    if (argv.json) {
      const output = JSON.stringify(allResults, null, 2);
      if (argv.output) {
        writeFileSync(argv.output, output, "utf-8");
      } else {
        console.log(output);
      }
      return;
    }

    if (allResources.length === 0) {
      console.log(chalk.dim("\n  No resources discovered."));
      return;
    }

    console.log("");
    console.log(chalk.bold(`  Discovered ${allResources.length} resources across ${targetPlugins.length} providers`));
    console.log("");
    console.log(renderResourceTable(allResources));

    if (argv.output) {
      writeFileSync(argv.output, JSON.stringify(allResults, null, 2), "utf-8");
      console.log(chalk.dim(`\n  Results saved to ${argv.output}`));
    }
  } catch (err) {
    handleError(err);
  }
}
