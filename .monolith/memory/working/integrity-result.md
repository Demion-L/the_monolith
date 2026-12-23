---
type: working
id: integrity-result
stability: volatile
---

## Last Integrity Check

**Status:** PASS
**Date:** 2026-12-23
**Story:** BETA-001 — Structured update/validate/reconcile output; version 0.2.0-beta.1

**Source:** campaign MEMORY-RECONSTRUCTION-001; written by `monolith finalize campaign` from OBSERVED `monolith evidence run` records that were VERIFIED at the campaign plan; not a hand-written attestation.
**Records:**
- EVD-0366: `npx tsc --noEmit` → pass (OBSERVED, exit 0, HEAD d3cba44ff437)
- EVD-0367: `node scripts/check-build-integrity.mjs` → pass (OBSERVED, exit 0, HEAD d3cba44ff437)
- EVD-0369: `npx vitest run --reporter=dot` → pass (OBSERVED, exit 0, HEAD d3cba44ff437)
- EVD-0371: `pnpm test:ui` → pass (OBSERVED, exit 0, HEAD d3cba44ff437)
- EVD-0372: `npx vue-tsc --noEmit -p ui/tsconfig.json` → pass (OBSERVED, exit 0, HEAD d3cba44ff437)
- EVD-0381: `npx vitest run src/brief/reconcile.test.ts src/cli/output.test.ts src/cli/style.test.ts src/cli/ui.test.ts src/ideas/agent-integration.test.ts src/init/init-safety.test.ts src/managed/managed.test.ts src/update/update.test.ts` → pass (OBSERVED, exit 0, HEAD d3cba44ff437)
