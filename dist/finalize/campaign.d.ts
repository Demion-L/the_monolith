/**
 * Campaign finalization: one owner-approved, ordered, idempotent pass over several Stories.
 *
 * It is an ORCHESTRATOR over the existing mechanisms and owns no state of its own:
 *   - each Story is finalized by `planFinalization` / `applyFinalization` (same targets, same checks, same digests);
 *   - Evidence is the existing `monolith evidence` records (OBSERVED, pass, VERIFIED at the current HEAD); a record that
 *     belongs to no Story (project-wide, e.g. tsc/build/tests) counts for a Story only if the manifest says it `covers` it,
 *     and a record tied to another Story never counts;
 *   - Missions are read from the Mission state and must be `completed` (a finished Mission still does not finalize a Story);
 *   - Owner Approval is the same digest handshake: one campaign digest binds the manifest, the HEAD, every cited record
 *     and the per-Story digests of a SIMULATION of the whole sequence run on a throw-away copy of the instance.
 *
 * `integrity-result.md` / `governance-result.md` (the attested files the single-Story flow requires) are written per Story
 * from the cited records, only after all gates passed, so the existing per-Story checks stay the only finalization gate.
 *
 * Partial execution: Stories are applied in dependency order and apply stops at the first Story that is not finalized;
 * the rest are NOT_ATTEMPTED. Re-running re-plans: finalized Stories report ALREADY_FINALIZED and are skipped, the rest
 * roll forward (a changed state needs a new digest, exactly as for a single Story). No rollback, as in ADR-022.
 */
import type { Mission } from '../coordinatorium/types.js';
import { type AssessedEvidence } from '../handover/evidence.js';
import { type Check } from './core.js';
import { type FinalizationProposal } from './proposal.js';
export declare const CAMPAIGN_SCHEMA_VERSION = 1;
declare const EVIDENCE_KINDS: readonly ["integrity", "governance"];
export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];
export interface CampaignStory {
    proposal: FinalizationProposal;
    /** Story ids that must be finalized first: campaign members (ordered before this one) or already recorded in story-index. */
    dependsOn: string[];
    /** Mission ids linked to this Story; each must exist and be `completed`. */
    missions: string[];
}
export interface EvidenceGroup {
    kind: EvidenceKind;
    ids: string[];
    /** Story ids this group is claimed to verify. A project-wide record counts only for the Stories listed here. */
    covers: string[];
}
export interface CampaignManifest {
    schemaVersion: 1;
    campaign: {
        id: string;
        title: string;
    };
    stories: CampaignStory[];
    evidence: EvidenceGroup[];
}
export type ManifestParse = {
    ok: true;
    manifest: CampaignManifest;
} | {
    ok: false;
    errors: string[];
};
/** `resolveProposal` turns a `{ "proposalFile": "..." }` entry into the parsed JSON (the CLI reads files; tests pass objects). */
export declare function parseManifest(raw: unknown, resolveProposal?: (file: string) => unknown): ManifestParse;
/** Reads a manifest file; `proposalFile` entries are read relative to the manifest (regular files only, bounded). */
export declare function loadManifest(file: string): ManifestParse;
export type StoryOutcome = 'READY' | 'ALREADY_FINALIZED' | 'BLOCKED' | 'NOT_EVALUATED';
export interface CampaignStoryPlan {
    storyId: string;
    order: number;
    status: StoryOutcome;
    checks: Check[];
    /** Digest of this Story's own finalization plan in the simulation (READY only). */
    simulatedDigest?: string;
}
export interface CampaignPlan {
    status: 'READY' | 'NOT_READY' | 'ALREADY_FINALIZED';
    campaignId: string;
    digest: string;
    order: string[];
    stories: CampaignStoryPlan[];
    blockers: string[];
    diagnostics: string[];
}
export interface CampaignDeps {
    missions?: () => Promise<Mission[]>;
    evidence?: () => AssessedEvidence[];
    head?: () => string | null;
    /** Test seam: called after each Story was finalized for real (lets a test inject a fault mid-run). */
    afterStoryApplied?: (storyId: string) => void;
}
/** Dependency order (Kahn, manifest order breaks ties). `cycle` lists the stories that could not be ordered. */
export declare function orderStories(stories: CampaignStory[]): {
    order: string[];
    cycle: string[];
};
export declare function planCampaign(targetDir: string, manifest: CampaignManifest, deps?: CampaignDeps): Promise<CampaignPlan>;
export type CampaignApplyStatus = 'FINALIZED' | 'ALREADY_FINALIZED' | 'PARTIAL' | 'REFUSED';
export interface CampaignApplyResult {
    status: CampaignApplyStatus;
    campaignId: string;
    finalized: string[];
    already: string[];
    failed?: {
        storyId: string;
        status: string;
        message: string;
    };
    notAttempted: string[];
    plan: CampaignPlan;
    diagnostics: string[];
}
export declare function applyCampaign(targetDir: string, manifest: CampaignManifest, approvedDigest: string, deps?: CampaignDeps): Promise<CampaignApplyResult>;
export {};
//# sourceMappingURL=campaign.d.ts.map