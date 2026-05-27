package executor

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/arbade/rot-balance/internal/lockfile"
	"github.com/arbade/rot-balance/internal/rollback"
	"github.com/arbade/rot-balance/internal/signal"
	"github.com/arbade/rot-balance/pkg/models"
)

const stateDir = ".rot-balance"
const stateFile = "state.json"

type StepHandler func(step models.RotationStep) (rollback.UndoFunc, error)

type Engine struct {
	plan     *models.RotationPlan
	lock     *lockfile.Lock
	rollback *rollback.Engine
	handlers map[models.Action]StepHandler
	state    *models.ExecutionState
}

func New(plan *models.RotationPlan) *Engine {
	e := &Engine{
		plan:     plan,
		lock:     lockfile.New(""),
		rollback: rollback.New(),
		handlers: make(map[models.Action]StepHandler),
		state: &models.ExecutionState{
			PlanID:    plan.PlanID,
			StartedAt: time.Now(),
			Status:    models.ExecRunning,
		},
	}
	return e
}

func (e *Engine) RegisterHandler(action models.Action, handler StepHandler) {
	e.handlers[action] = handler
}

func (e *Engine) Execute() error {
	if err := e.lock.Acquire(); err != nil {
		return err
	}
	signal.OnShutdown(func() {
		fmt.Println("emergency shutdown: executing rollback...")
		e.rollback.Execute()
		e.lock.Release()
	})
	defer e.lock.Release()

	if err := os.MkdirAll(stateDir, 0700); err != nil {
		return fmt.Errorf("create state dir: %w", err)
	}

	for _, step := range e.plan.Steps {
		handler, ok := e.handlers[step.Action]
		if !ok {
			return e.fail(fmt.Errorf("no handler for action: %s", step.Action))
		}

		stepExec := models.StepExecution{
			Sequence:  step.Sequence,
			Status:    models.StepRunning,
			StartedAt: time.Now(),
		}

		e.checkpoint()

		undo, err := handler(step)
		if err != nil {
			stepExec.Status = models.StepFailed
			stepExec.Error = err.Error()
			e.state.Steps = append(e.state.Steps, stepExec)
			return e.fail(err)
		}

		if undo != nil {
			e.rollback.Push(step.Sequence, step.Action, undo)
		}

		stepExec.Status = models.StepCompleted
		stepExec.CompletedAt = time.Now()
		e.state.Steps = append(e.state.Steps, stepExec)
		e.checkpoint()
	}

	e.state.Status = models.ExecCompleted
	e.checkpoint()
	return nil
}

func (e *Engine) fail(originalErr error) error {
	e.state.Status = models.ExecRollingBack
	e.checkpoint()

	rollbackErrs := e.rollback.Execute()

	if len(rollbackErrs) > 0 {
		e.state.Status = models.ExecFailed
		e.checkpoint()
		return fmt.Errorf("rotation failed: %w; rollback also failed: %v", originalErr, rollbackErrs)
	}

	e.state.Status = models.ExecRolledBack
	e.checkpoint()
	return fmt.Errorf("rotation failed and rolled back: %w", originalErr)
}

func (e *Engine) checkpoint() {
	data, err := json.MarshalIndent(e.state, "", "  ")
	if err != nil {
		fmt.Fprintf(os.Stderr, "warning: could not marshal state: %v\n", err)
		return
	}
	path := filepath.Join(stateDir, stateFile)
	if err := os.WriteFile(path, data, 0600); err != nil {
		fmt.Fprintf(os.Stderr, "warning: could not write state: %v\n", err)
	}
}
