# Student Presentation Peer Review — Implementation Specification

Version: 1.0 · November 5, 2026 · Ready for MVP implementation

## 1. Purpose and success criteria

Build a small, mobile-friendly web app for constructive peer feedback during student presentations. Reviewers scan a session QR code, select a presenter from a dropdown, score a rubric, award an independent overall 1–5-star rating, and submit short written feedback. Instructors organize sessions, inspect individual reviews and aggregates, and publish private read-only feedback links for presenters.

A reviewer should finish in about two minutes on a phone. An instructor should run a session without creating student accounts. Results must stay private until the instructor explicitly publishes them.

## 2. Product decisions

- Each session belongs to one authenticated instructor. Multiple instructors may use the app with strict data isolation.
- Reviewers and presenters need no accounts. A presenter can also be a reviewer.
- Reviews are anonymous to presenters. Store a random browser participant ID, not reviewer names, email addresses, student IDs, or device fingerprints.
- The session invitation is a bearer link: anyone possessing it can join while collection is open. This is a classroom feedback tool, not verified attendance or high-stakes grading.
- Allow one review per browser participant per presenter per session. Another browser/device or cleared cookies can bypass this limit. Do not promise one review per person.
- Tell reviewers not to review themselves; identity-free access cannot reliably enforce this.
- Use a fixed rubric in MVP. Overall stars are independent of criterion scores. Do not calculate a composite grade or rank students.
- Publish a snapshot of feedback. Later submissions, renaming, or moderation do not change published results until explicit republication.
- Store timestamps in UTC; show local dates with a timezone label where relevant.

## 3. Roles and authorization

| Role | Permissions | Restrictions |
| --- | --- | --- |
| Instructor | Manage owned sessions/presenters; review all submissions; moderate; publish, rotate, and revoke links; delete data | No access to other instructors' records |
| Reviewer | Join an open session; see active presenter labels; submit reviews; see own confirmation | Cannot read peer reviews, aggregates, instructor details, or feedback links; cannot edit submissions |
| Presenter link holder | Read one presenter's published snapshot | No editing, reviewer identities, other presenters, or session-wide results |
| Other visitor | Sign-in page or generic unavailable-link page | No session discovery or roster search |

Presenter links are private by possession, not identity-bound. Anyone receiving a forwarded link can read it. Explain this beside the instructor's copy-link action.

## 4. MVP scope

### Included

- Managed instructor authentication with verified email sign-in.
- Create, edit, open, close, reopen, and delete sessions.
- Add presenters manually or paste one name per line; optional project title; reorder and deactivate presenters.
- Session-specific QR code, normal join link, copy action, and downloadable QR image.
- Mobile review form with fixed rubric, independent overall stars, and required short feedback.
- Server validation, transactional writes, retry-safe submission, and browser-level duplicate protection.
- Instructor review list, counts, means, and score distributions per presenter.
- Comment hiding, whole-review exclusion, publication preview, and private snapshot links.
- Link expiry, rotation, revocation, accessible error states, and basic instructor audit records.

### Deferred

Student accounts, verified attendance, enforced self-review prevention, co-instructors, LMS integration, institutional SSO, email delivery, files/slide uploads, custom rubrics or weights, review editing, grade calculation, AI feedback, public leaderboards, and CSV import/export. The instructor manually sends copied presenter links using existing school communication tools.

## 5. Lifecycle and field rules

Sessions have `draft`, `open`, and `closed` states. Create as draft; require at least one active presenter to open. Closing rejects new joins and submissions, including forms already open. Reopening retains existing reviews and duplicate limits. Closing does not revoke presenter feedback links.

The join token stays stable across close/reopen. Rotation invalidates the previous QR/link and reviewer grants derived from that invitation generation, without deleting submitted reviews. New joins use the replacement token.

| Field | Validation |
| --- | --- |
| Session title | Required, 1–120 characters |
| Session description | Optional, maximum 500 characters |
| Presenter display name | Required, 1–100 characters |
| Project title | Optional, maximum 150 characters |
| Written feedback | Required, 10–500 Unicode code points after trimming |

Trim surrounding whitespace and reject blank required values. Use Unicode code-point counts consistently on client and server. Bulk paste shows a roster preview before saving. Identical presenter names are allowed but must be distinguishable through project title or a stable short label. Use IDs, never names, as relationships.

Presenters without reviews may be deleted. Once reviews exist, deactivate instead: hide from new selection while retaining results and snapshots. An open session must retain at least one active presenter. Deleting a session requires confirmation naming the session and removes its child data and link access.

## 6. Review rubric and form

Show active presenters in instructor-defined order as a touch-friendly list; never select a default person. Label each choice with the display name plus project title or distinguishing label. Choosing a presenter opens that presenter’s review form.

| Key | Criterion | Guidance |
| --- | --- | --- |
| `clarity` | Clarity and organization | Clear purpose, understandable explanations, logical sequence |
| `materials` | Slides and materials | Readability, useful visuals, appropriate amount of content |
| `project` | Project quality | Quality of work, reasoning, evidence, and demonstrated results |
| `delivery` | Delivery and engagement | Audible voice, pace, audience connection, explanation |
| `understanding` | Subject understanding | Command of topic and explanation of choices/tradeoffs |
| `timing` | Time management | Pacing and completion within allotted time |

Each criterion requires a choice: integer 1–5 or explicit “Not observed.” Color the 1–5 choices from red (1) through yellow (3) to green (5). Keep each anchor available on hover and in its accessible name; show the selected choice under the control. No score is preselected. Require at least four numeric criterion scores without repeating the scale or minimum-scored guidance above the question list.

Represent Not observed as a null score in a submitted score row. Missing controls are invalid and distinct from explicit null choices.

Overall rating is a separate required integer 1–5, displayed as selectable stars with numeric labels and accessible text. Use the same anchors. Do not derive or prefill it from the rubric.

Require one plain-text feedback field, prompted: “Please provide any additional comments and feedback to the presenter.” Show a character count and a reminder to be respectful and avoid personal information. Never render feedback as HTML or Markdown.

Show the selected presenter and project details prominently above the review questions. Label the presenter's description “Project overview” and show any provided project link there as “Project link.” Changing presenters after content entry asks for confirmation; acceptance clears the form, cancellation preserves it. Failed requests preserve input in memory. On success, clear input and offer “Review another presenter.” Submitted reviews are final; instructors may exclude invalid reviews but cannot rewrite text or scores.

## 7. User flows

### A. Prepare and run a session

1. Instructor signs in, creates a session, and adds presenters.
2. Instructor reviews the roster, rubric, and privacy defaults.
3. Instructor opens collection and displays the large QR code or copies the normal join link.
4. During class, instructor refreshes results as needed and closes collection when complete.

### B. Join and review

1. Reviewer scans QR or opens join URL.
2. Server validates token and open state; show session title, purpose, privacy notice, and Start review.
3. Start review creates/reuses a secure browser participant cookie and a grant for this session/invitation generation.
4. After a brief Neumont logo splash with expanding yellow circular rings, reviewer sees the optional session logo above the title, then chooses a presenter from the list. Previously reviewed presenters are disabled and labeled “Already reviewed on this browser.” The reviewer can return to the list without losing a draft; switching presenters after entering answers requires confirmation.
5. Reviewer completes rubric, overall stars, and feedback; errors appear inline with an accessible error summary.
6. Server saves the complete review atomically. Show success only after confirmation.
7. Reviewer may select another presenter. Never show classmates' scores.

### C. Inspect, moderate, and publish

1. Instructor opens results and selects a presenter.
2. Instructor inspects counts, distributions, and individual submissions.
3. Instructor may hide a comment or exclude a whole review, with a private reason.
4. Instructor previews exactly what the presenter will see and publishes an eligible snapshot.
5. Instructor copies and sends the private link manually.
6. Later changes show “Changes since publication”; instructor explicitly republishes or revokes access.

### D. Read personal feedback

1. Presenter opens their private link without signing in.
2. Page shows presenter/project, session title, publication time, included review count, aggregate scores, and visible comments.
3. Suppressed criteria show “Insufficient responses.” There is no navigation to classmates or session results.
4. Unknown, malformed, expired, and revoked links show the same generic unavailable page.

## 8. Aggregates, moderation, and publication

- An included review is a review not excluded by the instructor. Exclusion removes its scores and comment from all current aggregates/publication previews, while retaining the raw record for instructor inspection.
- Hiding a comment removes only its text from presenter output; its scores still count. Allow restoring comments/reviews. Record actor, timestamp, and reason for moderation.
- Criterion mean = sum of included numeric scores divided by their count. Ignore Not observed. Display one decimal, numeric count, Not observed count, and counts for each value 1–5. No numeric scores means “No scores,” never zero.
- Overall mean = sum of included overall stars divided by included review count. Show one decimal and counts for each star value. Compute from raw values, never rounded means.
- No class comparison, leaderboard, weighted composite, or automatic grade conversion.
- Instructor sees all results immediately, including small response counts.
- Publishing requires at least three included reviews. A criterion appears to presenters only if it has at least three numeric scores; otherwise suppress its mean and distribution. This mitigates exposure but does not guarantee anonymity.
- With publication eligibility met, include non-hidden comments. Omit reviewer IDs, exact submission timestamps, individual score rows, internal reasons, and excluded content. Randomize comment order once per snapshot and persist it.
- Build a sanitized snapshot in one consistent database transaction. Include labels, rubric definitions, included count, allowed summaries/distributions, comment strings, and publication time. Public payload contains no source review IDs.
- Republishing atomically replaces the snapshot at the current active link. If results fall below the threshold, reject publication; instructor must revoke the prior link or restore eligibility.
- Moderation or renaming leaves an old snapshot unchanged. Warn clearly when published content is affected and offer a prominent Revoke now action.
- Compare a results revision with the published revision to detect changes. Session-wide invalidation is acceptable for MVP, even if conservative.

Arithmetic fixture: overall scores 5, 4, 3 produce mean 4.0 and count 3. A criterion with 5, 3, and Not observed has instructor mean 4.0, numeric count 2, Not observed count 1; its presenter output is suppressed. Excluding the review with overall 3 leaves two included reviews and blocks new publication.

## 9. Screens and routes

| Screen / illustrative route | Required content |
| --- | --- |
| `/sign-in` | Instructor sign-in, recoverable errors |
| `/instructor` | Owned sessions, state, presenter/review counts, create action, sign out |
| `/instructor/sessions/:id` | Details, ordered roster, presenter actions, lifecycle controls, deletion |
| `/instructor/sessions/:id/join` | Large QR, title/state, copy link, download QR, rotate invitation |
| `/join/:token` | Token exchange, privacy notice, Start review, dark-by-default circular sun/moon theme toggle, closed/invalid states |
| `/review/:sessionId` | Neumont logo header (without the “Presentation Review” title), optional transparent session logo above the title at up to 112.5 CSS px wide, grant-protected Neumont logo splash with expanding yellow circular rings (respect reduced motion), dark-by-default circular sun/moon theme toggle, active presenter list, optional presenter-specific image above presenter/project details, rubric, stars, feedback, validation |
| `/review/:sessionId/success` | Grant-protected confirmation and review-another action |
| `/instructor/sessions/:id/results` | Counts, aggregate table, refresh, presenter drill-down |
| `/instructor/sessions/:id/presenters/:presenterId` | Paginated reviews, moderation, publication preview and link controls |
| `/feedback/:token` | Sanitized read-only snapshot or generic unavailable state |

Every screen needs loading, empty, success, and actionable error states as applicable. Use a single-column phone form with no horizontal scroll at 320 CSS pixels. Target touch controls of at least 44 × 44 CSS pixels. Provide native radio semantics or equivalent for rubric/stars, keyboard navigation, visible focus, associated labels, adequate contrast, and announced errors/status. QR always has a normal link alternative. Copy buttons report success/failure and permit manual copying.

## 10. Data model

Use UUID primary keys, timezone-aware timestamps, foreign keys, migrations, and database constraints. Authentication-provider tables may replace equivalent logical fields below.

| Entity | Fields and constraints |
| --- | --- |
| `instructor_profiles` | `id` references auth user; `created_at`. Keep email in auth provider rather than duplicating it |
| `sessions` | `id`, `owner_id`, `title`, nullable `description` and `session_image_url`, `state`, unique `join_token_hash`, integer `join_generation`, `results_revision`, timestamps, nullable `opened_at`, `closed_at` |
| `presenters` | `id`, `session_id`, `display_name`, nullable `project_title`, `sort_order`, `active`, timestamps; unique `(id, session_id)` |
| `criteria` | `key` primary key, label, description, sort order; six immutable seeded rows |
| `participants` | Random `id`, `created_at`, `last_seen_at`; no identity fields |
| `participant_sessions` | `participant_id`, `session_id`, `join_generation`, `joined_at`; primary key `(participant_id, session_id)` |
| `reviews` | `id`, `session_id`, `presenter_id`, `participant_id`, `overall_rating` integer 1–5, `feedback_text`, `idempotency_key`, `created_at`; unique `(session_id, presenter_id, participant_id)` and `(participant_id, idempotency_key)` |
| `review_scores` | `review_id`, `criterion_key`, nullable integer `score` constrained to 1–5 when non-null; primary key `(review_id, criterion_key)` |
| `review_moderation` | `review_id` primary key, `comment_hidden`, `excluded`, private `reason`, `updated_by`, `updated_at`; defaults false; reason required for hiding/exclusion |
| `feedback_publications` | `id`, `session_id`, unique `presenter_id`, `snapshot_json`, `schema_version`, `source_revision`, `published_at`, `published_by` |
| `feedback_links` | `id`, `publication_id`, unique `token_hash`, `expires_at`, nullable `revoked_at`, `created_at`; at most one unrevoked link per publication |
| `audit_events` | `id`, actor, session, action, target type/ID, minimal metadata, timestamp; no raw tokens or feedback text |

Enforce review presenter/session membership with a composite foreign key `(presenter_id, session_id)`. Publications must reference the same presenter/session pair. Derive ownership from session records, never client-supplied owner IDs. Index foreign keys, owner lookups, review-by-presenter queries, token hashes, and uniqueness constraints.

Server submission logic requires exactly six distinct known criterion rows, at least four numeric choices, valid overall stars, and feedback bounds. Insert review plus score rows in one transaction. Use session row locking or equivalent serialization for submissions versus close/rotation. A submission committed before close succeeds; a new submission authorized after close fails. Prevent presenter deactivation racing a successful new submission similarly.

Increment results revision on new reviews, moderation, and label changes. Session deletion cascades through dependent records, including review scores, moderation, publications, links, and session audit events.

## 11. Server contracts and error behavior

Equivalent server actions are acceptable. All instructor requests authenticate and verify session ownership. Reviewer requests derive participant identity exclusively from a secure cookie and validate the current session grant.

| Operation | Contract |
| --- | --- |
| Session/presenter mutations | Validate ownership, field limits, and lifecycle rules; return owned objects only |
| `POST /api/join` | Accept token, validate open session, create/reuse participant/grant, return safe summary |
| `GET /api/sessions/:id/review-context` | Return safe session/active roster, rubric, and this participant's reviewed presenter IDs |
| `POST /api/reviews` | Accept session/presenter IDs, six `{criterionKey, score}` entries, overall stars, feedback, client UUID idempotency key |
| Instructor results reads | Return counts/aggregates; paginate individual reviews, default 25 and maximum 100 |
| Instructor moderation | Verify owner and reason, update flags/revision, write audit event |
| Instructor publish | Validate threshold, atomically build snapshot, create link if needed; return raw token only on creation |
| Instructor rotate/revoke | Atomically invalidate old access; rotation generates replacement and resets expiry |
| `GET /api/feedback/:token` | Validate hash/expiry/revocation every time; return allowlisted snapshot only |

Use 400 for malformed input, 401 for missing instructor authentication, 403 for invalid reviewer grants, 404 for unknown/unauthorized owned resources, 409 for duplicates/closed collection/stale invitation, 422 for field or publication validation, and 429 with Retry-After for rate limits. All presenter-link failures have the same 404 shape/page.

Idempotency: the same participant/key and normalized payload returns the original receipt without inserting again. A reused key with different payload returns 409. A new key for an already-reviewed presenter returns 409 “Already submitted.” Resolve concurrent uniqueness conflicts safely. A successful submission retry may return its receipt after closure or invitation rotation, provided the participant cookie matches; perform receipt lookup before new-submission eligibility checks. Never return other participants' receipts. Keep the same key during client retries and disable repeated clicks while pending.

If collection closes or invitation rotates while the form is open, preserve input in memory and explain the next action. Rotation requires rescanning the new QR. Do not queue offline submissions or claim success before server confirmation.

## 12. Privacy and security

### Authentication, authorization, and links

- HTTPS only. Validate instructor identity and ownership on every protected server operation.
- Generate separate join and presenter tokens using at least 256 bits of cryptographic randomness. Store SHA-256 hashes only; sequential IDs are never access secrets.
- Feedback expiry defaults to 30 days; instructor may choose 7, 30, or 90 days. Rotation resets expiry. Revocation/expiry must apply on every read.
- Show raw links only at generation. If lost, offer Rotate and copy new link; do not retain plaintext tokens for recovery.
- Participant cookie is Secure, HttpOnly, SameSite=Lax, server-validated or signed, and expires after 30 days. Cookie loss produces a new participant; browser-supplied participant IDs are not identity.
- Deny direct anonymous access to private database tables. With Supabase, enable row-level security and owner-scoped authenticated policies. Keep privileged keys server-only; privileged server code independently checks caller authorization.
- Explicitly test cross-session presenter injection, guessed IDs, cross-owner access, and public payload leakage.

### Browser and abuse controls

- Send `Cache-Control: no-store` on protected/token pages and responses; do not cache them in a service worker/CDN. Send `Referrer-Policy: no-referrer` and `X-Robots-Tag: noindex, nofollow` on token pages. Avoid third-party analytics/scripts there.
- Redact tokens, cookies, feedback, and request bodies from application, proxy, hosting, and error logs. Configure token-bearing routes to log patterns rather than complete paths.
- Escape feedback as plain text. Use parameterized queries, restrictive content security policy, and same-origin/CSRF defenses on cookie-authenticated mutations.
- Initial configurable rate limits: join 60/minute/IP; submit 10/minute/participant and 300/minute/IP; feedback reads 120/minute/IP. Use a shared production limiter; test a classroom sharing one network. These controls do not establish reviewer identity.
- No global roster discovery; join access reveals only the roster required for reviewing. Do not expose instructor email on public pages.
- Explain data collected, instructor access, presenter anonymity limits, forwarded-link risk, browser duplicate limitations, and deletion schedule in a short join notice. Warn that written comments can reveal identity.

### Retention and deletion

Default deletion is 180 days after session creation. Show the date to instructors. A daily job removes expired sessions and dependent data; manual deletion acts immediately and invalidates links. Remove orphan participants after 30 days of inactivity when they have no retained reviews or grants.

Use backups with a documented maximum 30-day retention. Live deletion is immediate; restricted backups may retain data until expiry. Keep minimal deletion tombstones outside restorable application backups until backup expiry, and reapply them before serving restored data. Document actual provider behavior before launch. Deployment must follow the school's approved hosting, access, and retention choices; this specification alone does not establish legal or institutional compliance.

## 13. Practical suggested stack

| Area | Suggestion | Reason |
| --- | --- | --- |
| Application | Next.js App Router and TypeScript | One codebase for mobile UI and server endpoints |
| Styling | Tailwind CSS with accessible native controls | Straightforward responsive UI |
| Database/auth | Supabase PostgreSQL and Supabase Auth | Relational constraints, migrations, managed instructor authentication, ownership policies |
| Validation | Zod plus database constraints | Shared field definitions with authoritative server enforcement |
| QR generation | Maintained local QR library | Avoid sending private join tokens to external QR services |
| Hosting | School-approved Node-compatible managed hosting | Simple deployment with approved region and central configuration |
| Verification | Unit tests, real-database integration tests, Playwright | Validate math, permissions, transactional behavior, and complete flows |

Select supported stable versions when implementation begins and pin a lockfile. Separate development/staging/production credentials. Realtime subscriptions are unnecessary: refresh instructor results on request and after mutations.

Primary implementation references: Next.js [Route Handlers](https://nextjs.org/docs/app/api-reference/file-conventions/route) and Supabase [Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security). These document server handlers and database access policies; privileged server code still needs explicit authorization.

## 14. Acceptance criteria

All items are MVP release gates.

| ID | Scenario | Expected behavior |
| --- | --- | --- |
| AC-01 | Create/edit session and roster | Persist valid fields/order; reject blanks; distinguish identical names |
| AC-02 | Open collection | Require an active presenter; QR and normal link join the correct session |
| AC-03 | Join on phone | No student account required; only safe session roster/rubric exposed |
| AC-04 | Fresh review | No presenter is preselected; criteria and stars are unselected |
| AC-05 | Missing criterion, fewer than four numeric choices, or missing stars | Client and server reject; explicit Not observed works within the numeric minimum |
| AC-06 | Feedback lengths 9, 10, 500, 501 Unicode code points after trim | Reject 9/501, accept 10/500; markup displays literally |
| AC-07 | Change presenter after typing | Confirm/reset on acceptance; cancellation preserves form |
| AC-08 | Submit valid review | One review and exactly six score rows commit atomically; success follows confirmation |
| AC-09 | Double click, timeout retry, concurrent duplicate | One review; same key/payload returns original receipt; conflicting payload/key gets specified conflict |
| AC-10 | Close/rotate while form open | New unauthorized submissions fail; valid pre-close commit survives; input preserved |
| AC-11 | Inactive or cross-session presenter ID | Server rejects even if client UI is bypassed |
| AC-12 | Load section 8 arithmetic fixture | Exact means/counts/distributions and publication suppression match specification |
| AC-13 | Hide comment or exclude review | Hiding retains scores; exclusion removes scores/text; raw record and reason stay instructor-only |
| AC-14 | Publish fewer than three included reviews | Reject without creating a snapshot/link |
| AC-15 | Publish eligible presenter | Only sanitized snapshot exposed; low-count criteria suppressed; no identities or individual score rows |
| AC-16 | Add review/moderate/rename after publication | Old snapshot unchanged; changes indicator visible; republish is atomic |
| AC-17 | Expire/revoke/rotate/malformed feedback link | Identical unavailable response; old access fails without stale cache; replacement works |
| AC-18 | Other instructor guesses IDs or calls private database APIs | No unauthorized reads/writes; owner policies and server checks hold |
| AC-19 | Reviewer changes participant ID or requests results | Body identity ignored/rejected; no other reviews, aggregates, or links leak |
| AC-20 | Keyboard, screen reader, 320px viewport | Labels, stars, focus, errors, QR alternative, and submission remain usable |
| AC-21 | Network failure before/after response | No false success; input retained; retry reconciles original write |
| AC-22 | Manual/retention deletion | Live child data removed, links immediately fail, deletion replay handles restores |
| AC-23 | Inspect production privacy settings | No sensitive logs, required headers present, no privileged keys in browser assets |
| AC-24 | Staging load: 100 concurrent reviewers, 500 stored reviews | No lost/duplicate writes; p95 submit under 2 seconds and results read under 3 seconds excluding external network delay; shared-IP limits permit classroom usage |

## 15. Implementation milestones

1. **Foundation and ownership:** App skeleton, migrations, rubric seed, instructor auth, owner policies, two-instructor fixtures. Exit: cross-owner and anonymous-access tests pass.
2. **Session administration:** Lifecycle, roster, join token exchange/rotation, QR and normal link. Exit: AC-01–03 and lifecycle checks pass; no token logging.
3. **Reviewer experience:** Accessible form, participant grants, validation, atomic submission, idempotency and network recovery. Exit: AC-04–11, AC-19–21 pass, including real-database concurrency tests.
4. **Instructor insights:** Aggregate queries, pagination, moderation, audit events, results revisions. Exit: AC-12–13 pass with explicit arithmetic fixtures.
5. **Private publication:** Preview/snapshot, suppression, link expiry/rotation/revocation, read-only page. Exit: AC-14–18 pass with payload inspection.
6. **Launch readiness:** Retention job, deletion replay, logging/headers, shared limiter, accessibility and load checks, deployment guide. Exit: AC-22–24 and all earlier gates pass; rehearse two presenters across multiple reviewer browsers.

## 16. Handoff and definition of done

Deliver a working staging app; reproducible local setup; migrations and synthetic seed data; environment example with placeholders only; access policies; tests for validation/math, permissions, retries, lifecycle races, and snapshot isolation; and evidence of passing acceptance criteria.

Provide a short instructor guide covering opening collection, displaying QR, reviewing/moderating results, publishing, sending copied links, and revoking access. Provide an operations guide covering deployment, secrets, rate limits, sensitive-log redaction, retention scheduling, backup restoration/deletion replay, and rollback.

The MVP is complete when an instructor can prepare a session, collect reviews from phones, inspect accurate results, publish eligible presenters' private feedback, and revoke access while preserving isolation between students and instructors.
