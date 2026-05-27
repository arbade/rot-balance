package rollback

import (
	"fmt"

	"github.com/arbade/rot-balance/pkg/models"
)

type UndoFunc func() error

type Engine struct {
	stack []undoEntry
}

type undoEntry struct {
	sequence int
	action   models.Action
	undo     UndoFunc
}

func New() *Engine {
	return &Engine{}
}

func (e *Engine) Push(sequence int, action models.Action, undo UndoFunc) {
	e.stack = append(e.stack, undoEntry{
		sequence: sequence,
		action:   action,
		undo:     undo,
	})
}

func (e *Engine) Execute() []error {
	var errs []error
	for i := len(e.stack) - 1; i >= 0; i-- {
		entry := e.stack[i]
		fmt.Printf("rolling back step %d (%s)...\n", entry.sequence, entry.action)
		if err := entry.undo(); err != nil {
			errs = append(errs, fmt.Errorf("rollback step %d: %w", entry.sequence, err))
		}
	}
	e.stack = nil
	return errs
}

func (e *Engine) Depth() int {
	return len(e.stack)
}
