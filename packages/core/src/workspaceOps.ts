export type { Added, OpContext } from './ops/context'
export { systemContext } from './ops/context'
export type { AgentPatch, NewAgentInput } from './ops/agents'
export { addAgent, DEFAULT_AGENT_NAME, removeAgent, updateAgent } from './ops/agents'
export type { NewSkillInput, SkillPatch } from './ops/skills'
export { addSkill, DEFAULT_SKILL_NAME, removeSkill, updateSkill } from './ops/skills'
export type { NewSkillFileInput, SkillFilePatch } from './ops/skillFiles'
export { addSkillFile, removeSkillFile, updateSkillFile } from './ops/skillFiles'
export { connect, disconnect, disconnectPair } from './ops/links'
export { delegate, setDelegationStep, undelegate, undelegatePair } from './ops/delegations'
export type { NodeMove, WorkspacePatch } from './ops/workspace'
export {
  asImportedWorkspace,
  createWorkspace,
  duplicateWorkspace,
  EMPTY_VIEWPORT,
  importedName,
  moveNodes,
  setExportOptions,
  setViewport,
  setWorkflowInputs,
  updateWorkspace,
} from './ops/workspace'
export {
  agentsOfSkill,
  agentSlugs,
  callersOf,
  delegatesOf,
  findAgent,
  findDelegation,
  findLink,
  findSkill,
  skillSlugs,
  skillsOfAgent,
} from './ops/queries'
export type { RemovalImpact } from './removalImpact'
export { describeAgentRemoval, describeSkillRemoval } from './removalImpact'
