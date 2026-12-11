# Proposed public release file review

Do not stage or publish until reviewed. The repository already contains extensive uncommitted work; preserve it and inspect the actual diff before deciding what belongs in a commit.

- Intended source: `backend/app/`, `backend/tests/`, `frontend/src/`, `frontend/tests/`, frontend configuration and package manifests, `pyproject.toml`, `.env.example`, `frontend/.env.example`, `.gitignore` and `AGENTS.md`.
- Intended documentation: `README.md`, `docs/`, and the synthetic evaluation cases and outputs in `data/evaluation/`, after checking their contents and provenance.
- Intended utilities: `scripts/`, after inspecting every script and confirming live-provider probes are clearly labeled.
- Exclude `gemini_test.json`: it is an 88-byte request-shaped JSON file containing one text field, and common credential fields and patterns were absent. No content is reproduced here. The file is ignored and remains on disk.
- Exclude credentials, populated environment files, databases and sidecars, logs, temporary `.test-*` directories, virtual environments, `node_modules`, build output and model weights/caches. Keep source tests. Ignore rules do not remove already tracked files or secrets from Git history.

The project owner reports a security review. The local audit additionally checked tracked and untracked path names, the one reachable local commit, and a limited set of common secret formats without printing values. No dedicated secret scanner was found on PATH. The targeted pattern scan found no matches, but cannot prove no secrets or private data exist. A user-specific local Windows path appears in the existing commit's historical version of `docs/IMPLEMENTATION_PLAN.md`, even though it was removed from the current file. The existing commit also contains a personal author name and placeholder email. A normal push includes that history; resolve its publication implications with the owner before pushing. Do not rewrite history without approval. If any real credential is found, revoke or rotate it.

Suggested commit message: `feat: complete FactoryVoice AI v1.0 multilingual maintenance prototype`.
