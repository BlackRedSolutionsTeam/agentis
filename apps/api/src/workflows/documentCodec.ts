import {
  AGENT_FILE_FORMAT,
  APP_INFO,
  CURRENT_AGENT_FILE_VERSION,
  type Workspace,
} from '@agentis/core'
import { parseAgentFile, type AgentFileError, type ParseResult } from '@agentis/core/agent-file'

export type DocumentCheck =
  | { ok: true; workspace: Workspace; migratedFrom?: number; sizeBytes: number }
  | { ok: false; errors: AgentFileError[] }

function toCheck(parsed: ParseResult): DocumentCheck {
  if (!parsed.ok) return { ok: false, errors: parsed.errors }
  return {
    ok: true,
    workspace: parsed.workspace,
    sizeBytes: Buffer.byteLength(JSON.stringify(parsed.workspace)),
    ...(parsed.migratedFrom === undefined ? {} : { migratedFrom: parsed.migratedFrom }),
  }
}

export function checkWorkspaceDocument(
  document: unknown,
  version: number = CURRENT_AGENT_FILE_VERSION,
): DocumentCheck {
  const text = JSON.stringify({
    format: AGENT_FILE_FORMAT,
    version,
    savedAt: new Date().toISOString(),
    app: { name: APP_INFO.name, version: APP_INFO.version },
    workspace: document,
  })
  return toCheck(parseAgentFile(text, Buffer.byteLength(text)))
}

export function checkAgentFileText(text: string): DocumentCheck {
  return toCheck(parseAgentFile(text, Buffer.byteLength(text)))
}
