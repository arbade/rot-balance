package models

import "time"

type ExecutionState struct {
	PlanID    string           `json:"plan_id"`
	StartedAt time.Time       `json:"started_at"`
	Status    ExecutionStatus  `json:"status"`
	Steps     []StepExecution  `json:"steps"`
}

type ExecutionStatus string

const (
	ExecRunning    ExecutionStatus = "running"
	ExecCompleted  ExecutionStatus = "completed"
	ExecFailed     ExecutionStatus = "failed"
	ExecRollingBack ExecutionStatus = "rolling_back"
	ExecRolledBack ExecutionStatus = "rolled_back"
)

type StepExecution struct {
	Sequence    int        `json:"sequence"`
	Status      StepStatus `json:"status"`
	StartedAt   time.Time  `json:"started_at,omitempty"`
	CompletedAt time.Time  `json:"completed_at,omitempty"`
	Error       string     `json:"error,omitempty"`
	RollbackRef string     `json:"rollback_ref,omitempty"`
}
