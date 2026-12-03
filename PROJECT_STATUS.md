# Namaste Video — F14 reference migration

Updated 3 December 2026. This ledger describes this repository, not the reference author's deployment.

## Source and scope

The application and UI were replaced at the user's request with [akshaymarch7/namaste-video-ai](https://github.com/akshaymarch7/namaste-video-ai), development checkpoint [`2d74909b00bb372b6e887e908f659dfd077aaf94`](https://github.com/akshaymarch7/namaste-video-ai/commit/2d74909b00bb372b6e887e908f659dfd077aaf94). This is the last F14 verification checkpoint immediately before F15 video review/export. F15–F22 implementations have not been imported. The source's main branch only contains F01.

The imported Cinema UI, domain services, schemas, pipeline, fixtures and tests are retained. The intentional storage adaptation replaces R2/S3 with authenticated Cloudinary assets and a same-origin media route. The configured GitHub upstream remains this user's repository; ongoing work targets `origin/dev`. Reference documentation is design/history, not an instruction to publish to the author's repository.

Previous local code is preserved in ignored `.recovery/before-reference-f14`; the last pushed prior implementation is `5d3370933e0d0a123142657ab2d355aa4c13e302`. Provider secrets remain ignored. Existing database records are not overwritten or migrated implicitly: the reference uses a different schema and separate configured database.

## Feature inventory

| ID | Imported implementation | Verification in this checkout |
|---|---|---|
| F00 | Local narration/Remotion prototype and recovery pipeline | 38 prototype tests and 72-second synthetic MP4 passed |
| F01 | Next.js workspace, Cinema tokens, primitives and responsive shell | Production build and desktop/mobile/tablet smoke checks passed |
| F02 | MongoDB schema, indexes and migrations | Isolated MongoDB checks passed in 248-test web suite |
| F03 | Better Auth internal admission and sessions | Invite-only model; session/admission regression checks passed |
| F04 | Sign-in, recovery and private routes | Manual sign-in passed; route/session regression checks passed |
| F05 | Owner-scoped project APIs | Regression checks passed in 248-test web suite |
| F06 | Cinema My videos library | Regression checks passed; library manual checks passed |
| F07 | Draft autosave and conflicts | Regression checks passed in 248-test web suite |
| F08 | Brainstorming and narration previews | Existing Gemini/ElevenLabs configuration mapped; mocked regression checks passed; live AI verification pending |
| F09 | Validated storyboards and bounded repair | Regression checks passed in 248-test web suite |
| F10 | Combined storyboard/script review | Regression checks passed; full manual review remains |
| F11 | Revision proposals, restore and immutable approval | Regression checks passed in 248-test web suite |
| F12 | Cloudinary private storage replacing source R2 | Authenticated raw upload/read, replay, wrong-hash rejection and unsigned denial passed against live Cloudinary |
| F13 | Durable generation orchestration and local workers | Regression checks passed in 248-test web suite; hosted service activation not claimed |
| F14 | Narration, PlanV2 render integration, validation, retained prior output | Source checkpoint supports local execution; hosted rendering was deferred upstream and is not claimed complete here |

## Entry points and limits

- `npm run dev`: web application in `apps/web`, including `/sign-in` and `/projects`. `/videos` redirects to the reference library for existing bookmarks.
- `npm run db:setup` and `npm run auth:operator -- setup`: explicit schema setup using the separate migration credential.
- `npm run generations:worker`: local F14 renderer; it must not run inside a short-lived Vercel request.
- Cloudinary credentials belong in ignored `apps/web/.env.local`. `MEDIA_GATEWAY_ORIGIN` is the application origin; `/media/:token` validates expiring/revocable grants before returning checksum-verified bytes. No public Cloudinary URLs are returned.
- Cloudinary stores original bytes as authenticated raw assets, preserving audio, MP4, captions and JSON artifacts without transformations. Reads are bounded to 64 MiB; the app verifies the entire object before serving ranges, which trades bandwidth for integrity in this pilot.
- The imported source uses approved internal accounts rather than public signup. Previous users/projects require an explicit data migration before they can appear in the replacement application.
- Vercel project creation from `dev` was completed earlier, but hosting, Inngest activation and deployment-specific environment configuration are not verified for this replacement.

## Migration verification

Actual checks run in this checkout on Node 24:

- Both TypeScript checks and all 38 prototype tests passed; all 248 web tests passed with an isolated MongoDB replica set.
- Next 16.5.0 production build passed. Next was upgraded from the imported version and compatible lockfile security updates applied. Audit still reports 16 transitive vulnerabilities (5 moderate, 11 high; zero critical); dependency remediation remains open.
- Live Cloudinary probe passed upload/read, exact-byte replay, wrong-hash rejection and denial of unsigned access; disposable remote asset cleaned up.
- Synthetic PlanV2 fixture rendered a validated 72-second, 1080x1920 H.264 MP4 at 30 fps in 182.4 seconds. Node peak RSS was 782320 KiB, excluding renderer children. This was a silent fixture, not a live narrated or hosted end-to-end run. A representative comparison frame was visually checked.
- Manual Chrome: approved test-account sign-in, project creation, library, idea editing, autosave and persistence after reload passed. Desktop and 390x844 mobile library checks, plus mobile and 768x1024 tablet editor checks passed; tablet had no horizontal overflow. Full storyboard/media browser acceptance remains outstanding.
- Backported the upstream sign-in pre-hydration credential protection from 53765f5, without importing F15. Added Windows Remotion binary/environment compatibility and deterministic auth-test child-process cleanup.
- Secrets remain in ignored environment files. Existing production data and accounts have not been migrated. Hosted Inngest/rendering activation, real provider narration and deployment acceptance remain outstanding.
