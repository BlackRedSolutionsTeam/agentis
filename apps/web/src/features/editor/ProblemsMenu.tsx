import { CircleAlert, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { type Issue, countIssues, validateWorkspace } from '@agentis/core'
import { useWorkspaceStore } from '@/features/workspace'
import { cn } from '@/shared/ui/cn'
import { Popover } from '@/shared/ui/Popover'

interface ProblemsMenuProps {
  onFocusNode: (id: string) => void
}

export function ProblemsMenu({ onFocusNode }: ProblemsMenuProps) {
  const [open, setOpen] = useState(false)
  const workspace = useWorkspaceStore((state) => state.workspace)
  if (workspace === null) return null
  const issues = validateWorkspace(workspace).filter((issue) => issue.code !== 'workspace-empty')
  const { errors, warnings } = countIssues(issues)
  if (issues.length === 0) return null

  function pick(issue: Issue): void {
    setOpen(false)
    if (issue.target.kind === 'workspace') return
    useWorkspaceStore.getState().select({ nodeIds: [issue.target.id], linkIds: [] })
    onFocusNode(issue.target.id)
  }

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="end"
      panelLabel="Problemas do workspace"
      className="w-[min(24rem,calc(100vw-1.5rem))] p-1.5"
      trigger={
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={`Problemas (${issues.length})`}
          aria-expanded={open}
          onClick={() => {
            setOpen(!open)
          }}
          className={cn(
            'hover:bg-surface-3 flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium whitespace-nowrap transition-colors duration-(--dur-fast)',
            errors > 0 ? 'text-err' : 'text-warn',
          )}
        >
          {errors > 0 ? (
            <CircleAlert size={14} aria-hidden="true" />
          ) : (
            <TriangleAlert size={14} aria-hidden="true" />
          )}
          <span className="tabular" aria-hidden="true">
            <span className="hidden sm:inline">Problemas </span>
            <span className="sm:hidden">{issues.length}</span>
            <span className="hidden sm:inline">({issues.length})</span>
          </span>
        </button>
      }
    >
      <p className="text-text-3 px-2 pt-1 pb-1.5 text-xs">
        {errors} {errors === 1 ? 'erro' : 'erros'} bloqueiam o .zip · {warnings}{' '}
        {warnings === 1 ? 'aviso' : 'avisos'}
      </p>
      <ul className="max-h-72 overflow-auto">
        {issues.map((issue, index) => (
          <li key={`${issue.code}-${issue.target.id}-${index}`}>
            <button
              type="button"
              onClick={() => {
                pick(issue)
              }}
              className="hover:bg-surface-3 flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors duration-(--dur-fast)"
            >
              {issue.severity === 'error' ? (
                <CircleAlert size={14} className="text-err mt-0.5 shrink-0" aria-label="Erro" />
              ) : (
                <TriangleAlert size={14} className="text-warn mt-0.5 shrink-0" aria-label="Aviso" />
              )}
              <span className="text-text-2">{issue.message}</span>
            </button>
          </li>
        ))}
      </ul>
    </Popover>
  )
}
