export type {
  CoordinatoriumState,
  StrategicState,
  TacticalState,
  Mission,
  MissionStatus,
  MissionResult,
  Checkpoint,
  MissionOwner,
  PreviousOwner,
  PriorSession,
} from './types.js';
export { STATE_SCHEMA_VERSION, STORY_ID_RE, createInitialState } from './types.js';

export {
  CoordinatoriumError,
  StateCorruptedError,
  StateSchemaError,
  LockTimeoutError,
  LockUnsafeError,
  StateFileError,
  MissionNotFoundError,
  InvalidTransitionError,
  ValidationError,
  MissionNotActiveError,
  CheckpointNotFoundError,
  MissionOwnershipError,
  StateLocationError,
  StateAdoptionRequiredError,
  StateAdoptError,
} from './errors.js';
export type { CoordinatoriumErrorCode } from './errors.js';

export {
  readState,
  mutateState,
  validateState,
  stateFilePath,
  STATE_FILE_NAME,
  MAX_STATE_BYTES,
  projectTarget,
  trustedDirectoryTarget,
} from './state-keeper.js';
export type { StateWriteTarget, StateReadTarget } from './state-keeper.js';
export { startMission, listMissions, getMission, finishMission } from './mission.js';
export type { StartMissionInput, FinishMissionInput } from './mission.js';
export { createCheckpoint, listCheckpoints, getCheckpoint } from './checkpoint.js';
export type { CreateCheckpointInput } from './checkpoint.js';
export {
  resolveStateLocation,
  stateReadTargetOf,
  stateWriteTargetOf,
  collectStateProvenance,
  inspectStateFile,
  listWorktrees,
  formatSplitBrain,
} from './state-location.js';
export type { StateLocation, StateProvenance, StateMode, StateFileInfo, SplitBrainReport, LocalStateCandidate } from './state-location.js';
export { adoptState, planAdoption } from './adopt.js';
export type { AdoptPlan, AdoptResult, AdoptOptions } from './adopt.js';

export { enrollMission, handoffMission, releaseSession, currentMissions, enrollmentIdentity, autoMissionTitle } from './enrollment.js';
export type { EnrollmentStatus, EnrollmentResult } from './enrollment.js';
export { deriveExecutionContext, resolveWorktreeRoot, describeOwnership, assertMissionAccess } from './context.js';
export type { ExecutionContext, OwnershipView, OwnershipRelation, OwnerLiveness } from './context.js';
export { readExecutionConfig } from './execution-config.js';
export type { ExecutionConfig, ExecutionMode, FailurePolicy } from './execution-config.js';
