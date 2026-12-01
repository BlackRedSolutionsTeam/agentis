import { AGENT_FILE_FORMAT, CURRENT_AGENT_FILE_VERSION } from '../limits'
import type { Agent, Delegation, ExportOptions, Link, Skill, SkillFile, Workspace } from '../types'

export interface AppInfo {
  name: string
  version: string
}

export interface SerializeOptions {
  app: AppInfo
  savedAt: string
}

function agentToJson(agent: Agent): Agent {
  return {
    id: agent.id,
    slug: agent.slug,
    name: agent.name,
    description: agent.description,
    instructions: agent.instructions,
    model: agent.model,
    tools: [...agent.tools],
    color: agent.color,
    icon: agent.icon,
    position: { x: agent.position.x, y: agent.position.y },
    createdAt: agent.createdAt,
    updatedAt: agent.updatedAt,
  }
}

function fileToJson(file: SkillFile): SkillFile {
  return { id: file.id, path: file.path, content: file.content }
}

function skillToJson(skill: Skill): Skill {
  return {
    id: skill.id,
    slug: skill.slug,
    name: skill.name,
    description: skill.description,
    instructions: skill.instructions,
    files: skill.files.map(fileToJson),
    position: { x: skill.position.x, y: skill.position.y },
    createdAt: skill.createdAt,
    updatedAt: skill.updatedAt,
  }
}

function linkToJson(link: Link): Link {
  return {
    id: link.id,
    agentId: link.agentId,
    skillId: link.skillId,
    createdAt: link.createdAt,
  }
}

function delegationToJson(delegation: Delegation): Delegation {
  return {
    id: delegation.id,
    fromAgentId: delegation.fromAgentId,
    toAgentId: delegation.toAgentId,
    ...(delegation.step === undefined ? {} : { step: delegation.step }),
    createdAt: delegation.createdAt,
  }
}

function exportOptionsToJson(options: ExportOptions): ExportOptions {
  return {
    delegationMode: options.delegationMode,
    board: options.board,
    maxDepth: options.maxDepth,
    sessionTimeoutMinutes: options.sessionTimeoutMinutes,
    allowedCommands: [...options.allowedCommands],
    codexSandboxNetwork: options.codexSandboxNetwork,
  }
}

function workspaceToJson(ws: Workspace): Workspace {
  return {
    id: ws.id,
    name: ws.name,
    description: ws.description,
    agents: ws.agents.map(agentToJson),
    skills: ws.skills.map(skillToJson),
    links: ws.links.map(linkToJson),
    delegations: ws.delegations.map(delegationToJson),
    exportOptions: exportOptionsToJson(ws.exportOptions),
    viewport: { x: ws.viewport.x, y: ws.viewport.y, zoom: ws.viewport.zoom },
    createdAt: ws.createdAt,
    updatedAt: ws.updatedAt,
  }
}

export function serializeAgentFile(ws: Workspace, options: SerializeOptions): string {
  const envelope = {
    format: AGENT_FILE_FORMAT,
    version: CURRENT_AGENT_FILE_VERSION,
    savedAt: options.savedAt,
    app: { name: options.app.name, version: options.app.version },
    workspace: workspaceToJson(ws),
  }
  return `${JSON.stringify(envelope, null, 2)}\n`
}
