# Namaste Video — F14 reference migration

## 5 December 2026 — Vercel hosted-render integration

- The Vercel Inngest route now executes the approved generation job with the existing Cloudinary storage and free ElevenLabs configuration. It calls the PlanV2 renderer directly instead of spawning a local `tsx` child process, so the worker no longer depends on a local source-tree path.
- `/api/inngest` is explicitly Node.js with a 300-second route limit. Remotion native packages are externalized for deployment bundling. Instagram connection/publication remains intentionally deferred.
- Preview authentication now trusts Vercel's runtime-provided `VERCEL_URL` alongside the canonical `BETTER_AUTH_URL`, so preview-origin sign-in requests are accepted without allowing arbitrary origins.
- Preview-origin mutations now use the same explicit origin allowlist: project draft autosave, idea suggestions, storyboard/revision/approval actions, generation/video actions, media access and preference writes no longer reject a valid Vercel preview with `INVALID_ORIGIN`. This fixes the hosted idea page's "We couldn't confirm the save" blocker.
- Hosted storyboard planning now has an Inngest cron worker (`storyboard-worker`) that claims persisted `storyboardQueue` records and runs the same bounded Gemini planner used locally. The Vercel route registers this worker alongside generation and outbox dispatch; video rendering still requires the separate hosted render execution path.
- Storyboard requests now also emit `namaste/storyboard.requested` immediately after queue admission; the hosted worker listens for that event as well as the recovery cron, so a valid request does not wait for a scheduled tick.
- Verification: web TypeScript check passed; production Webpack build passed; the focused jobs, generation-controller, video-review and Instagram regression suites pass (41/41 tests). The first Vercel preview for `0a7c1d1` failed before becoming live, so runtime dependencies are declared in `apps/web/package.json` for the project’s `apps/web` root. Vercel now shows both `INNGEST_SIGNING_KEY` and `INNGEST_EVENT_KEY` for Production and Preview (values intentionally not recorded). Commit `edad8f4` triggered a fresh Ready preview; its `/api/inngest` smoke check no longer returns the pre-sync 503. Authenticated F01–F17 browser acceptance remains dependent on a user session; Instagram/publication is deferred.
- Verification for this fix: web TypeScript check passed and the project HTTP regression (including an allowed preview-origin mutation) passed. The full projects suite still has a pre-existing checked-in OpenAPI snapshot drift unrelated to this change (13 passed, 1 failed).

## 5 December 2026 — production build verified; Netlify assessment

- Full production build passed with Node 24.22.3: compilation, TypeScript, static page generation and final optimization completed. The prior unfinished build is now resolved.
- Netlify is a candidate, not a verified rendering host. Its documented Free function allocation is 1 GB; larger allocations require Pro or Enterprise (https://docs.netlify.com/build/functions/usage-and-billing/). The earlier local Node peak of 782320 KiB excludes Chromium and cannot establish that rendering fits this limit. No paid upgrade or Netlify deployment was performed.
- F16 remains incomplete against the original backlog: the current caption endpoint creates a separate caption asset while reusing the MP4. Actual caption rerendering and saved-narration reuse still require implementation and testing. Earlier statements calling F16 complete refer only to the separate-caption implementation.
- Instagram connection, publication and scheduling are deferred by the user. Local end-to-end browser acceptance and hosted rendering remain pending; a successful web build alone does not verify generation.

## 4 December 2026 — F18 ready-run configuration; F14 hosted worker remains external

- Gemini latency correction: enabled supported minimal thinking for the configured `gemini-3-flash-preview`. All 11 provider tests pass. Live probe recovered from one 503 and validated six scenes / 76.4 seconds; authenticated Evaporation flow subsequently saved six scenes / 75.6 seconds and confirmed exact-version storyboard approval.
- F15 is complete as an authenticated local feature: owner-scoped video versions, exact-output approval, version selection, private playback, MP4/caption grants and review recovery are implemented at `/projects/:id/video`. The disposable auth launcher creates video-review collections, unavailable browser localStorage no longer crashes review, and idle generation polling no longer disables Generate video when no job is active.

- Follow-up: production build passed outside the Windows sandbox (sandbox junction creation was denied). Live `db:setup` completed `014-video-review`; no existing outputs needed backfill.
- F14/F15 end-to-end local acceptance passed on the approved Evaporation storyboard: free ElevenLabs check passed with overages disabled; saved speech was reused after timing diagnosis; render completed with a 2,698-frame (89.93-second) MP4 and 2,135-byte VTT. Cloudinary-backed video and caption assets are both `ready` and materialized as one video version. The hosted worker is the only remaining F14 infrastructure gate.
- With user approval, enabled ElevenLabs User access for the existing key. Subscription API confirmed `free`, 2,368/10,000 credits used, overages disabled, extension zero. No paid upgrade was made.
- An earlier queued request expired before a worker picked it up; the retry succeeded after the timing correction. F16 and F17 are implemented locally and F18 is configuration gated.

- F15 reference checkpoint `82b5749` has been adapted locally: owner-scoped video versions, exact-output approval, version selection, private playback and MP4/caption grants. Existing Cloudinary storage is retained. Entry point: `/projects/:id/video`.
- Web TypeScript check, production build, 36 job/video tests and the full local acceptance passed. The browser check confirmed the local authenticated review page; hosted playback remains gated by the persistent worker.
- Confirmed deployment limitation: `src/jobs/inngest.ts` returns `local-worker-required`; the hosted route deliberately does not execute Chromium in a short-lived Vercel request. A persistent Inngest/worker deployment is required to close the hosted F14 gate.
- Storyboard and generation panels poll every 2.5 and 3 seconds. Unexpected content changes reported by the user have not yet been reproduced.
- Free-plan ElevenLabs eligibility and remaining quota must be verified before a live narration test. No paid hosting or provider upgrades are authorized.
- F19–F22 remain outside this implementation slice. Local acceptance uses the configured free ElevenLabs tier (2,368/10,000 credits used; overages disabled) and Cloudinary only.
- F16 caption and video revision flow is complete locally: the video review screen loads editable VTT captions, saves a new immutable video version with a new Cloudinary caption asset while retaining the original MP4 and prior version, and links spoken narration changes back to storyboard review. The caption endpoint is owner scoped, origin checked and hash fenced. `npm run typecheck:web`, `npm run test:jobs` (36 tests) and the PlanV2 suite (16 tests) passed. Hosted rendering still requires the persistent worker described under F14.
- F17 preferences is complete locally: authenticated `/preferences` and `/api/preferences` persist timezone and the free Daniel default voice without changing existing projects. Updates require the current revision and same origin; invalid or stale writes are rejected. Web TypeScript and the production build passed. F18 remains the next slice.
- F18 authorization slice is ready to run locally: owner-scoped Instagram Login state, callback code exchange, profile binding, reconnect replacement, disconnect, exact callback validation, configuration status endpoint, and actionable Preferences messaging are present. The app requests Meta's approved Instagram scopes, keeps the App Secret server-only, and reports missing environment variables instead of returning an opaque redirect error. Live Meta authorization still requires the three server environment values and a reachable configured database; no paid provider was added.

Updated 3 December 2026. This ledger describes this repository, not the reference author's deployment.

## Source and scope

The application and UI were replaced at the user's request with [akshaymarch7/namaste-video-ai](https://github.com/akshaymarch7/namaste-video-ai), development checkpoint [`2d74909b00bb372b6e887e908f659dfd077aaf94`](https://github.com/akshaymarch7/namaste-video-ai/commit/2d74909b00bb372b6e887e908f659dfd077aaf94). That checkpoint was the last F14 verification point before the local F15–F18 slices were implemented. The source's main branch only contains F01.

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
| F14 | Narration, PlanV2 render integration, validation, retained prior output | Completed locally with real free ElevenLabs speech and validated MP4/VTT; hosted execution remains an infrastructure gate requiring a persistent worker |
| F15 | Video review, exact-version approval, private playback and download | Completed locally and authenticated against live MongoDB/Cloudinary; hosted rendering still requires a persistent worker |
| F16 | Caption and video revision flow | Completed locally: caption edits create a new immutable Cloudinary-backed version, spoken edits return to storyboard, and previous outputs remain available |
| F17 | Personal preferences UI/API | Completed locally: timezone and future-project voice preference persistence with revision and owner isolation |
| F18 | Personal Instagram authorization | Ready-run local authorization flow with validated configuration and actionable status; live OAuth callback verification remains pending environment values, database availability and an Instagram Professional account |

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
