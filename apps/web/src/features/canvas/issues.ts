import { type Id, type Workspace, validateWorkspace } from '@agentis/core'

export type IssueMap = ReadonlyMap<Id, readonly string[]>

export function issuesByNode(ws: Workspace): IssueMap {
  const result = new Map<Id, string[]>()
  for (const issue of validateWorkspace(ws)) {
    if (issue.severity !== 'error' || issue.target.kind === 'workspace') continue
    result.set(issue.target.id, [...(result.get(issue.target.id) ?? []), issue.message])
  }
  return result
}

function sameMessages(a: readonly string[], b: readonly string[] | undefined): boolean {
  return (
    b !== undefined && a.length === b.length && a.every((message, index) => message === b[index])
  )
}

export function stableIssues(previous: IssueMap, next: IssueMap): IssueMap {
  if (previous.size !== next.size) return next
  for (const [id, messages] of next) {
    if (!sameMessages(messages, previous.get(id))) return next
  }
  return previous
}
