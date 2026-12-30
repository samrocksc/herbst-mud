#!/usr/bin/env python3
"""Kanban board helper for herbst-mud."""
import argparse, os, re, sys, glob
from datetime import date

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", ".."))
STORIES = os.path.join(ROOT, "stories")
TASKS = os.path.join(ROOT, "tasks")
COMPLETED = os.path.join(ROOT, "completed")
BOARD = os.path.join(ROOT, "KANBAN.md")
COLUMNS = ["Backlog", "Ready", "In Progress", "Review", "Done"]


def parse_frontmatter(path):
    with open(path, encoding="utf-8") as f:
        text = f.read()
    m = re.match(r"^---\s*\n(.*?)\n---\s*\n", text, re.S)
    fm = {}
    if m:
        for line in m.group(1).splitlines():
            if ":" in line:
                k, v = line.split(":", 1)
                fm[k.strip()] = v.strip()
    return fm


def set_frontmatter(path, key, value):
    with open(path, encoding="utf-8") as f:
        text = f.read()
    m = re.match(r"^---\s*\n(.*?)\n---\s*\n", text, re.S)
    if not m:
        raise SystemExit(f"no frontmatter in {path}")
    lines = m.group(1).splitlines()
    out = []
    found = False
    for line in lines:
        if ":" in line and line.split(":", 1)[0].strip() == key:
            out.append(f"{key}: {value}")
            found = True
        else:
            out.append(line)
    if not found:
        out.append(f"{key}: {value}")
    new = "---\n" + "\n".join(out) + "\n---\n" + text[m.end():]
    with open(path, "w", encoding="utf-8") as f:
        f.write(new)


def next_id(prefix):
    nums = []
    for d in (STORIES, TASKS, COMPLETED):
        if not os.path.isdir(d):
            continue
        for p in glob.glob(os.path.join(d, "*.md")):
            fm = parse_frontmatter(p)
            mid = fm.get("id", "")
            if mid.startswith(prefix + "-"):
                try:
                    nums.append(int(mid.split("-")[-1]))
                except ValueError:
                    pass
    n = (max(nums) + 1) if nums else 1
    return f"{prefix}-{n:03d}"


def collect():
    items = []
    for d in (STORIES, TASKS, COMPLETED):
        if not os.path.isdir(d):
            continue
        for p in sorted(glob.glob(os.path.join(d, "*.md"))):
            fm = parse_frontmatter(p)
            fm["_path"] = os.path.relpath(p, ROOT)
            items.append(fm)
    return items


def slugify(s):
    s = re.sub(r"[^a-zA-Z0-9]+", "-", s).strip("-").lower()
    return s[:40] or "item"


def cmd_board(args):
    items = collect()
    by_status = {c: [] for c in COLUMNS}
    for it in items:
        st = it.get("status", "Backlog")
        by_status.setdefault(st, []).append(it)
    lines = ["# Kanban Board", "", f"_Generated {date.today().isoformat()} — run `kanban.py board` to refresh._", ""]
    for col in COLUMNS:
        lines.append(f"## {col}")
        lines.append("")
        col_items = by_status.get(col, [])
        if not col_items:
            lines.append("_empty_")
            lines.append("")
            continue
        for it in col_items:
            iid = it.get("id", "?")
            title = it.get("title", iid)
            typ = it.get("type", "")
            parent = it.get("parent", "")
            suffix = f" *(parent: {parent})*" if parent else ""
            lines.append(f"- `{iid}` [{typ}] {title}{suffix} — `{it.get('_path')}`")
        lines.append("")
    done_files = []
    for root, _, files in os.walk(COMPLETED):
        for fn in files:
            if fn.endswith(".md"):
                done_files.append(os.path.relpath(os.path.join(root, fn), ROOT))
    if done_files:
        lines.append("## Completed archive")
        lines.append("")
        for p in sorted(done_files):
            lines.append(f"- `{p}`")
        lines.append("")
    with open(BOARD, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
    print(f"wrote {BOARD}")


def cmd_new_story(args):
    title = " ".join(args.title)
    sid = next_id("STORY")
    fn = f"{sid}-{slugify(title)}.md"
    path = os.path.join(STORIES, fn)
    os.makedirs(STORIES, exist_ok=True)
    fm = f"""---
id: {sid}
title: {title}
type: story
status: Backlog
priority: med
difficulty: med
created: {date.today().isoformat()}
---
# {sid}: {title}

## Functional requirements

- TODO
"""
    with open(path, "w", encoding="utf-8") as f:
        f.write(fm)
    print(path)


def cmd_new_task(args):
    story_id = args.story_id
    title = " ".join(args.title)
    tid = next_id("TASK")
    fn = f"{tid}-{slugify(title)}.md"
    path = os.path.join(TASKS, fn)
    os.makedirs(TASKS, exist_ok=True)
    fm = f"""---
id: {tid}
title: {title}
type: task
status: Backlog
parent: {story_id}
priority: med
difficulty: med
created: {date.today().isoformat()}
---
# {tid}: {title}

## Notes

- TODO
"""
    with open(path, "w", encoding="utf-8") as f:
        f.write(fm)
    print(path)


def find_file(identifier):
    for d in (STORIES, TASKS, COMPLETED):
        if not os.path.isdir(d):
            continue
        for p in glob.glob(os.path.join(d, "*.md")):
            if os.path.basename(p) == identifier or os.path.relpath(p, ROOT) == identifier:
                return p
            fm = parse_frontmatter(p)
            if fm.get("id") == identifier:
                return p
    return None


def cmd_move(args):
    path = find_file(args.file)
    if not path:
        raise SystemExit(f"not found: {args.file}")
    if args.status not in COLUMNS:
        raise SystemExit(f"invalid status: {args.status}")
    set_frontmatter(path, "status", args.status)
    print(f"moved {os.path.relpath(path, ROOT)} -> {args.status}")


def cmd_complete(args):
    path = find_file(args.file)
    if not path:
        raise SystemExit(f"not found: {args.file}")
    set_frontmatter(path, "status", "Done")
    os.makedirs(COMPLETED, exist_ok=True)
    dest = os.path.join(COMPLETED, os.path.basename(path))
    os.replace(path, dest)
    print(f"completed -> {os.path.relpath(dest, ROOT)}")


def main():
    ap = argparse.ArgumentParser()
    sp = ap.add_subparsers(dest="cmd", required=True)
    sp.add_parser("board")
    p = sp.add_parser("new-story")
    p.add_argument("title", nargs="+")
    p = sp.add_parser("new-task")
    p.add_argument("story_id")
    p.add_argument("title", nargs="+")
    p = sp.add_parser("move")
    p.add_argument("file")
    p.add_argument("status")
    p = sp.add_parser("complete")
    p.add_argument("file")
    args = ap.parse_args()
    {"board": cmd_board, "new-story": cmd_new_story, "new-task": cmd_new_task,
     "move": cmd_move, "complete": cmd_complete}[args.cmd](args)

if __name__ == "__main__":
    main()
