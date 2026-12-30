# Kanban Board Skill for herbst-mud

## Purpose
A local, git-tracked Kanban workflow for the herbst-mud project. Work items are markdown files with YAML frontmatter; `KANBAN.md` at the repo root is regenerated from them by the Python script below.

## Folders
- `stories/` - Story files: a feature, the functional requirements.
- `tasks/` - Task files: parts of a story (functional and non-functional).
- `completed/` - Archive of done features (moved here by `kanban.py complete`).

## Statuses (KANBAN columns)
`Backlog` -> `Ready` -> `In Progress` -> `Review` -> `Done`.

A task's `parent` frontmatter field references its story id.

## Usage (via terminal tool)
```bash
python .agent/skills/kanban/scripts/kanban.py board        # rebuild KANBAN.md
python .agent/skills/kanban/scripts/kanban.py new-story "Title"
python .agent/skills/kanban/scripts/kanban.py new-task <story-id> "Title"
python .agent/skills/kanban/scripts/kanban.py move <file> <Status>
python .agent/skills/kanban/scripts/kanban.py complete <story-or-task-file>
```

## Frontmatter contract
```yaml
---
id: STORY-001
title: Short title
type: story | task
status: Backlog | Ready | In Progress | Review | Done
parent: STORY-001   # tasks only
priority: low | med | high
difficulty: easy | med | hard
created: 2026-11-03
---
```
