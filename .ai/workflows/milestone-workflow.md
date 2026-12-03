# Workflow: Milestone Execution

1. **Pre-Milestone Check**:
   - Inspect repository state (`git status`, existing modules, schema).
   - List affected files.
   - Review `AGENTS.md`, `.ai/rules/*`, and applicable `.ai/skills/*`.
   - Write down the implementation plan and identify security + database risks.
2. **Implementation**:
   - Follow Modular Monolith boundaries.
   - Keep diffs focused on the current milestone only.
3. **Post-Milestone Verification**:
   - `npm run typecheck`
   - `npm run lint`
   - `npm test`
   - `npm run test:e2e` (for milestones touching HTTP/DB endpoints)
   - `npm run build`
4. **Reporting**:
   - Summarize exact files created/modified and exact observed command outputs.
