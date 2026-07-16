# Contributing

Thanks for helping improve this plugin.

## Workflow

1. Create a feature branch from `main`:
   ```bash
   git checkout main
   git pull
   git checkout -b feature/your-change
   ```
2. Make focused commits with clear messages (`feat:`, `fix:`, `docs:`, `chore:`).
3. Open a pull request into `main`.
4. Keep the PR small and describe what changed and how to test it.

## Local checks

```bash
npm ci
npm run typecheck
npm run build
npm run parse:demo
```

## Scope

- Prefer config-driven behavior over hardcoded product logic — presets belong in `config/`, not `src/`.
- Keep parsing deterministic (no AI / OCR dependencies).
- Do not commit secrets, `.env`, or files under `data/`.
- Add new product examples under `config/presets/` rather than forking the core.
- **Contributions require maintainer approval.** This is an authorized-use product; see [README — Licensing](./README.md#licensing--authorized-use).
