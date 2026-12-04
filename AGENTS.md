# Development workflow

Deliver one feature slice at a time. Update PROJECT_STATUS.md in the same change as any implementation. Record what works, the entry point, what was verified and what remains. Distinguish design, local prototype, authenticated feature and hosted integration when reporting completion.

Commit and push each completed development step, feature and milestone to the configured GitHub upstream. Include the corresponding status update in the same commit. Review the staged files for secrets and local artifacts, run the relevant checks, and verify that the remote branch points to the pushed commit. Mention the commit in the handoff. If a push is blocked, tell the user what remains local and remind them before moving on.

Use dev for ongoing development and push each completed step to origin/dev. When the user approves a finalized release, merge dev into main through a pull request.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
