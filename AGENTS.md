# Staffweave agent instructions

## Scope and sources of truth

- This file is the single source of truth for shared agent instructions. `CLAUDE.md` must contain only `@AGENTS.md`. Do not duplicate instructions in other agent entry points.
- If present locally, read `PROJECT_BRIEF.md`, `PROJECT_SETUP.md` and `LOCAL_DEVELOPMENT.md` for owner context. These three files are private, gitignored and never required for a public checkout. Do not copy their contents into public artifacts without approval. Use approved English public specifications and ADRs for shared project knowledge.
- Existing remote: `git@github.com:mbettsteller/scoreweave.git`. This is an independent AGPL project integrating Strudel, not a Strudel mirror. Do not create a replacement repository.
- Read `LOCAL_DEVELOPMENT.md` if present. It is owner-specific, private and must not be committed. Do not infer its contents or expose internal infrastructure.
- English is mandatory for all code, identifiers, filenames, comments, docstrings, tests, fixtures (except intentional localization data), scripts, configuration keys, commit messages, public documentation, issues, pull requests and developer-facing messages. Use English as the default and fallback UI language. German and other translations belong only in dedicated localization resources and localized educational content. Never hardcode German text in application logic. Private owner communication may be in German.
- Keep `/PROJECT_BRIEF.md`, `/PROJECT_SETUP.md` and `/LOCAL_DEVELOPMENT.md` in the repository-root `.gitignore`. Verify that none is tracked or staged; ignore rules do not untrack files. Do not force-add them. Report existing tracking or accidental disclosure to the owner before any remediation or history changes.

## Engineering workflow

Use the official Matt Pocock skills (https://github.com/mattpocock/skills) as the primary engineering workflow. Verify installed versions and invocation conventions; use the actual skill instructions, not approximations. Run `setup-matt-pocock-skills` once per repo if not configured. Do not duplicate installations. GitHub Issues is preferred when the owner authorizes remote writes; otherwise use local tickets. Preserve glossary, ADRs, specs and ticket dependencies across agent sessions.

- Use `wayfinder` for multi-session greenfield planning, `grill-with-docs` for scoped design decisions, and the underlying `grilling`/`domain-modeling` disciplines through their documented entry points. Research facts independently; ask the owner about genuine tradeoffs, not already answered questions.
- Use `research` and `prototype` to reduce uncertainty; then `to-spec` and `to-tickets` to prepare agreed vertical slices. Do not skip decision gates or implement the entire roadmap at once.
- Use `implement` or `implement-spec`, `tdd`, `diagnosing-bugs` and `code-review` as appropriate. Maintain fast typecheck, unit, integration, browser and audio/visual feedback loops. Run real checks and report failures. Use `retro`, `handoff` and architecture skills when useful.
- Keep one coherent domain model and small interfaces. Record decisions rather than duplicating steering documents. Coordinate between Codex and Claude Code; avoid concurrent edits to the same files or branch.

## Visual development

Use the owner's configured local Visual MCP as the first choice for graphics, logo design and visual assets. Discover actual tools before calling them. If unavailable, report the blocker; do not silently substitute external generation. Higgsfield requires explicit prior owner approval, including final quality enhancement. Never treat a request for graphics as permission to use Higgsfield or incur external costs. Retain editable sources and verify asset provenance and licenses. No internal endpoint or credentials in public artifacts.

## Deployment

Check or update the Strudel pin monthly and when a real strudel.cc link fails. Follow the [Strudel update runbook](docs/strudel-update.md).

Prefer an initially simple static web deployment if the architecture permits it. The owner-specific target and infrastructure details are in the private `LOCAL_DEVELOPMENT.md` when available. Verify DNS, TLS, existing reverse proxy, server access, build output, routing, audio/MIDI browser requirements, isolation and rollback before proposing deployment. Do not hardcode infrastructure addresses, credentials or account details in shared code, CI or documentation. Keep deployment portable and require explicit owner approval before changing server configuration or DNS.

## Safety and release gates

Inspect git status and existing changes before editing. No destructive git commands, force pushes, overwriting existing user changes, new remote creation, public issues/PRs or visibility changes. After tests and builds pass, commit verified work, push it to the existing remote and deploy it to the existing playtest without asking for approval. Do not publish private infrastructure or secrets. Before public release, document name and logo clearance, dependency and asset licensing, complete upstream attribution and reproducible corresponding source for the deployed version. Verify tests and builds and obtain owner approval. Do not rely on private documents being available. Preserve upstream attribution; no unlicensed content or invented test/research results. Ask before material architectural or product commitments. Keep the initial PoC small and musically correct.

## Agent skills

Use the local Markdown tracker described in `docs/agents/issue-tracker.md` and the standard roles in `docs/agents/triage-labels.md`. Read `docs/agents/domain.md` for glossary and decision conventions. When present, resume first-milestone planning at `.scratch/first-milestone/map.md`.

## Silent host tests

Run every host Playwright test, browser probe, capture and preview-driven browser run through `.scratch/first-milestone/silent-host-browser` in the main checkout. The wrapper is gitignored, so use the main checkout's absolute path from a worktree. It sets `PULSE_SINK=scoreweave_tests` and silences speech. Get the owner's approval before using real sound. Use `pactl list sink-inputs` to verify that every test input uses `scoreweave_tests`.
