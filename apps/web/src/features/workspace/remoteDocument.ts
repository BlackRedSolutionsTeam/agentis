import {
  AGENT_FILE_FORMAT,
  APP_INFO,
  CURRENT_AGENT_FILE_VERSION,
  type Workspace,
} from '@agentis/core'
import { parseAgentFile, type AgentFileError } from '@agentis/core/agent-file'

export type DocumentResult =
  { ok: true; workspace: Workspace } | { ok: false; errors: AgentFileError[] }

export function documentToWorkspace(
  document: unknown,
  now: string = new Date().toISOString(),
): DocumentResult {
  const envelope = {
    format: AGENT_FILE_FORMAT,
    version: CURRENT_AGENT_FILE_VERSION,
    savedAt: now,
    app: { name: APP_INFO.name, version: APP_INFO.version },
    workspace: document,
  }
  const parsed = parseAgentFile(JSON.stringify(envelope))
  return parsed.ok
    ? { ok: true, workspace: parsed.workspace }
    : { ok: false, errors: parsed.errors }
}
