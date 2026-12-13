# Browser verification

Run `npm run test:e2e` to exercise the landing page and Apollo 11, 13, and 17.
Playwright starts Vite or reuses the server on port 5173. Run a single file
with `npx playwright test routing.spec.ts`. Use `npx playwright show-report`
to inspect failures and their traces.

Test observable behavior such as playback, seeking, panel selection, keyboard
access, and deep links. Use representative screen sizes for responsive flows.
Review appearance manually using the [visual reference](../../docs-plan/visual-reference.md).
Some tests use the historical media service, including channel transcripts.

## Verify the generated HTML

Run `npm run build`, then `npm run preview`. In a separate PowerShell terminal,
point Playwright at the preview server to check static and client-side metadata.

```powershell
$env:AIRT_LOCAL_BASE = "http://localhost:4173"
$env:AIRT_NO_WEB_SERVER = "1"
npx playwright test metadata.spec.ts
```

Close that terminal before returning to dev-server tests.
