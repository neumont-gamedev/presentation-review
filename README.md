# Presentation Review

Mobile-first peer feedback for student presentations. Reviewers scan a QR code, score a fixed rubric, give an overall star rating and write a short comment. Instructors moderate and publish private, read-only feedback links to presenters.

- Product spec: [DESIGN.md](DESIGN.md). Architecture and decisions: [CLAUDE.md](CLAUDE.md).
- For instructors: [docs/INSTRUCTOR_GUIDE.md](docs/INSTRUCTOR_GUIDE.md).

Built like [Herd](https://github.com/neumont-gamedev/neumont-herd): React + TypeScript + Vite, Firebase (Firestore, Auth, Storage, Hosting), no server code. Security rules do the server's job.

## Local setup

Needs Node 20.17+ and Java (for the Firebase emulators).

```sh
npm install
npm run dev:all        # emulators + Vite; or run `npm run emulators` and `npm run dev` separately
```

- App: <http://localhost:5173>. Phones on the same Wi-Fi can open `http://<laptop-ip>:5173`.
- Emulator UI: <http://localhost:4001>. The ports differ from Herd's, so both apps can run at once.
- The Auth emulator shows a fake Google sign-in. Use `rmaple@neumont.edu` (the owner) to get in.
- Emulator data is saved to `.emulator-data/` on a clean exit (Ctrl+C) and reloaded next time. It's gitignored because it holds roster names and photos.
- On the instructor Sessions page, choose **Create sample session** to add four fictional presenters and open a ready-to-try review session. This option only appears in development when connected to the local emulator. Open its QR/link in another browser profile to test reviewer submissions.

## Tests

```sh
npm test               # unit tests
npm run emulators      # in another terminal, for the next two
npm run test:rules     # security rules + data-layer flow against the emulators
npm run test:e2e       # Playwright browser test (first time: npx playwright install chromium)
```

## Deploying

The Firebase project is `presentation-review-d7c78` (alias `prod`). One-time setup in the Firebase console:

1. **Authentication → Sign-in method:** enable **Google** and **Anonymous**. Under **Settings → Authorized domains**, make sure the hosting domain is listed.
2. **Firestore:** create the database in production mode (choose the region carefully; it's permanent).
3. **Storage:** enable it. Newer Firebase projects may require the Blaze (pay-as-you-go) plan before Storage can be turned on. If so, either upgrade and set a budget alert (usage at class scale should be free), or ask for photos to be dropped, since everything else runs on the free Spark plan.
4. **Project settings → Your apps:** register a web app and copy its config into `.env.production.local` (see `.env.example`). This file is gitignored; `npm run dev` never uses it.

Then:

```sh
npx firebase login
npm run deploy         # build + hosting + Firestore/Storage rules + indexes
npm run deploy:rules   # rules only
```

The Storage rules for students' project images read Firestore (cross-service rules). The first time you deploy them, the Firebase CLI asks to grant Storage permission to read Firestore: answer yes. If it doesn't ask and uploads fail with "unauthorized", grant it in the Firebase console (Storage → Rules shows a prompt).

## Operations

- **Secrets:** there are none on the server. The web config in `.env.production.local` is public by design; access is enforced by `firestore.rules` and `storage.rules`. Never add service-account keys to this repo.
- **Instructors:** the owner (`rmaple@neumont.edu`, in `firestore.rules` and `src/data/auth.ts`) adds others on the console's Instructors page. Each instructor sees only their own classes and sessions.
- **Retention:** sessions are deleted 180 days after creation, the next time their owner signs in to the console (there's no scheduled job). Deleting a session or class is immediate and kills its links. If an instructor leaves, sign in as them or delete their data from the Firebase console.
- **Backups:** none are configured. If you enable Firestore backups or point-in-time recovery, keep retention at 30 days or less (DESIGN.md §12). Before serving a restored database, re-delete any sessions deleted since the backup.
- **Logs:** the app has no server logs or analytics. Tokens live in the URL fragment (`#/join/…`, `#/feedback/…`), which browsers never send to Hosting, so they never appear in request logs or `Referer` headers. Hosting also sends `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex` and a restrictive CSP (`firebase.json`).
- **Rate limits:** none (deferred; see CLAUDE.md). Firestore's own quotas apply. Set a budget alert if the project is ever moved to the Blaze plan.
- **Rollback:** Hosting → Release history → roll back a release. For rules, redeploy a previous commit with `npm run deploy:rules`.
