package main

import (
	"fmt"
	"os"

	"github.com/arbade/rot-balance/internal/signal"
	"github.com/spf13/cobra"
)

var version = "dev"

func main() {
	signal.Setup()

	rootCmd := &cobra.Command{
		Use:     "rot-balance",
		Short:   "AI-driven enterprise key rotation framework",
		Long:    "rot-balance safely discovers, plans, and executes zero-downtime key rotations across multi-cloud ecosystems.",
		Version: version,
	}

	rootCmd.AddCommand(initCmd())
	rootCmd.AddCommand(discoverCmd())
	rootCmd.AddCommand(planCmd())
	rootCmd.AddCommand(applyCmd())

	if err := rootCmd.Execute(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func initCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "init",
		Short: "Initialize rot-balance configuration",
		Long:  "Interactive setup wizard to configure AI provider, cloud credentials, and OS keychain integration.",
		RunE: func(cmd *cobra.Command, args []string) error {
			fmt.Println("rot-balance init: starting configuration wizard...")
			return nil
		},
	}
}

func discoverCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "discover",
		Short: "Discover and inventory cryptographic credentials",
		Long:  "Scan configured cloud providers to build a sanitized credential inventory. No secrets are stored or transmitted.",
		RunE: func(cmd *cobra.Command, args []string) error {
			fmt.Println("rot-balance discover: scanning infrastructure...")
			return nil
		},
	}
	cmd.Flags().StringSliceP("providers", "p", []string{"aws"}, "Cloud providers to scan (aws, gcp, azure)")
	cmd.Flags().StringP("output", "o", "", "Output file for inventory JSON")
	return cmd
}

func planCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "plan",
		Short: "Generate an AI-driven rotation plan",
		Long:  "Send sanitized inventory metadata to the configured AI engine and generate a validated rotation plan.",
		RunE: func(cmd *cobra.Command, args []string) error {
			fmt.Println("rot-balance plan: generating rotation plan...")
			return nil
		},
	}
	cmd.Flags().StringP("inventory", "i", "", "Path to inventory JSON from discover step")
	cmd.Flags().Bool("template", false, "Use deterministic template instead of AI planning")
	cmd.Flags().StringP("engine", "e", "", "Override AI engine (anthropic, openai, ollama)")
	return cmd
}

func applyCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "apply",
		Short: "Execute a rotation plan with transactional safety",
		Long:  "Execute the rotation plan with atomic checkpointing, file locking, and automatic LIFO rollback on failure.",
		RunE: func(cmd *cobra.Command, args []string) error {
			fmt.Println("rot-balance apply: executing rotation plan...")
			return nil
		},
	}
	cmd.Flags().StringP("plan", "p", "", "Path to rotation plan JSON")
	cmd.Flags().Bool("dry-run", false, "Validate permissions and connectivity without making changes")
	cmd.Flags().Bool("force", false, "Skip interactive confirmation prompts")
	return cmd
}
