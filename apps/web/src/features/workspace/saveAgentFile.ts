import { APP_INFO, slugify, type Workspace } from '@agentis/core'
import { serializeAgentFile } from '@agentis/core/agent-file'
import type { FileGateway, SaveResult } from '@/shared/platform/files/FileGateway'
import { AGENT_FILE_FILTERS } from './agentFileFilters'

export function agentFileName(workspace: Workspace): string {
  return `${slugify(workspace.name, 'workflow')}.agent`
}

export function agentFileText(
  workspace: Workspace,
  savedAt: string = new Date().toISOString(),
): string {
  return serializeAgentFile(workspace, { app: APP_INFO, savedAt })
}

export function saveAgentFile(files: FileGateway, workspace: Workspace): Promise<SaveResult> {
  return files.saveFile({
    suggestedName: agentFileName(workspace),
    data: agentFileText(workspace),
    filters: AGENT_FILE_FILTERS,
  })
}
