# Final submission checklist

The project owner reports completing desktop/mobile checks, English/Hindi/Marathi browser recognition, and the worker-to-technician workflow including history and audit. These are user-reported manual results; automated results remain listed below.

## Prototype

- [x] Python 3.12 suite: 74 passed on 2026-12-11, with one pytest cache warning.
- [x] Frontend type check and production build passed on 2026-12-11.
- [ ] Rehearse the redesigned worker → supervisor → technician UI on a fresh synthetic database; verify persisted history and audit.
- [ ] Check desktop and mobile, navigation, Hindi/Marathi rendering, duplicate warnings, confirmation controls, loading/errors, console and unauthorized access.
- [ ] Verify physical microphone only with permission; real Gemini transcription is unverified (latest synthetic request returned 502).
- [ ] Run the documented import diagnostic in ordinary PowerShell; investigate with an administrator only if the prior policy error recurs. Download the model deliberately and verify local speech before claiming it works.
- [ ] Test browser recognition using synthetic speech with explicit microphone permission; review the transcript and language behavior before demonstrating it. Browser-managed external processing may occur.
- [x] Verify the PowerShell launcher starts both services and proxies the API locally; protected endpoint rejects an unauthenticated request.
- [ ] Disclose deterministic chat, mock voice and mock knowledge; Gemini Enterprise and factory integrations are not connected.

## Repository

- [ ] Review staged and untracked files, generated evidence and Git history for secrets, personal data, databases and logs. Ignore rules do not remove tracked material.
- [ ] Review README commands on the demo machine. Preserve existing databases.
- [ ] Obtain approval before a public push. Never deploy demo identities publicly.

## Video, screenshots and submission

- [ ] Record and review a 1–2 minute video using [DEMO_SCRIPT.md](DEMO_SCRIPT.md), showing the real UI and synthetic data.
- [ ] Capture readable worker, supervisor duplicate/history and technician resolution screenshots; avoid secrets and personal data.
- [ ] Check the organizer's current requirements for links, format, duration, deadline, team details and disclosures; these have not been verified here.
- [ ] Document limitations and outstanding Enterprise entitlement, identity, security and integration decisions.
