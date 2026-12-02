export const LIMITS = {
  name: 80,
  workspaceDescription: 500,
  slug: 64,
  description: 1024,
  instructions: 100_000,
  skillLinesWarning: 500,
  model: 100,
  toolName: 100,
  toolsPerAgent: 50,
  filesPerSkill: 20,
  filePath: 200,
  fileContent: 200_000,
  agents: 200,
  skills: 500,
  links: 2_000,
  delegations: 1_000,
  delegationStep: 20,
  skillsPerAgentWarning: 32,
  agentFileBytes: 20 * 1024 * 1024,
  undoSteps: 100,
  undoGroupMs: 1_000,
  projects: 1_000,
} as const

export const EXPORT_OPTION_LIMITS = {
  maxDepth: { min: 2, max: 10, default: 5 },
  sessionTimeoutMinutes: { min: 1, max: 60, default: 15 },
  allowedCommands: { max: 20, maxLength: 100 },
} as const

export const SLUG_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

const FILE_SEGMENT = '[A-Za-z0-9_](?:[A-Za-z0-9._-]{0,62}[A-Za-z0-9_-])?'

export const SKILL_FILE_PATH_PATTERN = new RegExp(`^(?:${FILE_SEGMENT}/){0,2}${FILE_SEGMENT}$`)

export const AGENT_FILE_FORMAT = 'agentis.agent'
export const CURRENT_AGENT_FILE_VERSION = 4
