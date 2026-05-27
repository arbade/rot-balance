package models

import "time"

type RotationPlan struct {
	PlanID    string         `json:"plan_id"`
	CreatedAt time.Time      `json:"created_at"`
	Engine    string         `json:"engine"`
	Steps     []RotationStep `json:"steps"`
}

type RotationStep struct {
	Sequence   int               `json:"sequence"`
	Provider   Provider          `json:"provider"`
	Action     Action            `json:"action"`
	Parameters map[string]string `json:"parameters"`
	Status     StepStatus        `json:"status,omitempty"`
}

type Provider string

const (
	ProviderAWS    Provider = "aws"
	ProviderGitHub Provider = "github"
	ProviderGCP    Provider = "gcp"
	ProviderAzure  Provider = "azure"
)

type Action string

const (
	ActionCreateKey       Action = "CREATE_KEY"
	ActionUpdateConsumer  Action = "UPDATE_CONSUMER"
	ActionDeactivateKey   Action = "DEACTIVATE_KEY"
	ActionDeleteKey       Action = "DELETE_KEY"
)

type StepStatus string

const (
	StepPending   StepStatus = "pending"
	StepRunning   StepStatus = "running"
	StepCompleted StepStatus = "completed"
	StepFailed    StepStatus = "failed"
	StepRolledBack StepStatus = "rolled_back"
)
