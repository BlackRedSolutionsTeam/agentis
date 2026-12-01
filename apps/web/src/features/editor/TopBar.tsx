import { ArrowLeft, CircleHelp, Download, Ellipsis, Redo2, Undo2, Upload } from 'lucide-react'
import { useState } from 'react'
import { UserMenu } from '@/features/account'
import { ProjectCrumb } from '@/features/projects'
import { useWorkspaceStore, type AutosaveSnapshot } from '@/features/workspace'
import { Button, IconButton } from '@/shared/ui/Button'
import { Logo } from '@/shared/ui/Logo'
import { Popover } from '@/shared/ui/Popover'
import { DESKTOP_QUERY, TABLET_QUERY, useMediaQuery } from '@/shared/ui/useMediaQuery'
import { AiPresenceChip } from './AiPresenceChip'
import { useAppStore } from './appStore'
import { CloudSaveIndicator } from './CloudSaveIndicator'
import { FxMenu } from './FxMenu'
import { ProblemsMenu } from './ProblemsMenu'
import type { AiPresence } from './remoteSync'
import { WorkflowName } from './WorkflowName'

interface TopBarProps {
  workflowId: string
  snapshot: AutosaveSnapshot
  aiPresence: AiPresence
  aiChanges: number
  onBack: () => void
  onImport: () => void
  onRetrySave: () => void
  onResolveConflict: () => void
  onFocusNode: (id: string) => void
}

const MORE_ITEM =
  'text-text-2 hover:bg-surface-3 hover:text-text flex h-10 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] transition-colors duration-(--dur-fast) disabled:opacity-40 pointer-coarse:h-11'

export function TopBar(props: TopBarProps) {
  const desktop = useMediaQuery(DESKTOP_QUERY)
  const tablet = useMediaQuery(TABLET_QUERY)
  const canUndo = useWorkspaceStore((state) => state.canUndo)
  const canRedo = useWorkspaceStore((state) => state.canRedo)
  const undo = useWorkspaceStore((state) => state.undo)
  const redo = useWorkspaceStore((state) => state.redo)
  const openExportDialog = useAppStore((state) => state.openExportDialog)
  const setShortcutsOpen = useAppStore((state) => state.setShortcutsOpen)
  const [moreOpen, setMoreOpen] = useState(false)

  function inMore(action: () => void): () => void {
    return () => {
      setMoreOpen(false)
      action()
    }
  }

  return (
    <header className="from-void/95 absolute inset-x-0 top-0 z-30 flex h-12 items-center gap-1.5 bg-gradient-to-b to-transparent px-3 md:gap-2 md:px-4">
      <Button
        variant="ghost"
        onClick={props.onBack}
        aria-label="Voltar ao painel"
        title="Voltar ao painel (Alt+←)"
        className="gap-1.5 px-2 pointer-coarse:h-11"
      >
        <ArrowLeft size={15} aria-hidden="true" />
        <span className="hidden sm:inline">Painel</span>
      </Button>
      <span className="bg-border h-5 w-px" aria-hidden="true" />
      {desktop && <Logo size={20} />}
      <ProjectCrumb workflowId={props.workflowId} />
      <WorkflowName />
      <CloudSaveIndicator
        snapshot={props.snapshot}
        onRetry={props.onRetrySave}
        onResolve={props.onResolveConflict}
      />
      <AiPresenceChip presence={props.aiPresence} changes={props.aiChanges} />
      <span className="flex-1 self-stretch" />
      {tablet && (
        <>
          <IconButton
            label="Desfazer"
            shortcut="⌘Z"
            icon={<Undo2 size={16} aria-hidden="true" />}
            disabled={!canUndo}
            onClick={undo}
          />
          <IconButton
            label="Refazer"
            shortcut="⇧⌘Z"
            icon={<Redo2 size={16} aria-hidden="true" />}
            disabled={!canRedo}
            onClick={redo}
          />
        </>
      )}
      <ProblemsMenu onFocusNode={props.onFocusNode} />
      {desktop && (
        <>
          <FxMenu />
          <IconButton
            label="Atalhos de teclado"
            shortcut="?"
            icon={<CircleHelp size={16} aria-hidden="true" />}
            onClick={() => {
              setShortcutsOpen(true)
            }}
          />
          <Button variant="ghost" onClick={props.onImport}>
            <Upload size={14} aria-hidden="true" />
            Importar
          </Button>
        </>
      )}
      {tablet && (
        <Button
          variant="accent"
          onClick={() => {
            openExportDialog()
          }}
        >
          <Download size={14} aria-hidden="true" />
          Exportar
        </Button>
      )}
      {(!desktop || !tablet) && (
        <Popover
          open={moreOpen}
          onOpenChange={setMoreOpen}
          align="end"
          panelLabel="Mais ações"
          className="w-52"
          trigger={
            <IconButton
              label="Mais ações"
              icon={<Ellipsis size={16} aria-hidden="true" />}
              onClick={() => {
                setMoreOpen((value) => !value)
              }}
              className="pointer-coarse:size-11"
            />
          }
        >
          <div className="flex flex-col gap-0.5">
            {!tablet && (
              <>
                <button
                  type="button"
                  className={MORE_ITEM}
                  disabled={!canUndo}
                  onClick={inMore(undo)}
                >
                  <Undo2 size={15} aria-hidden="true" />
                  Desfazer
                </button>
                <button
                  type="button"
                  className={MORE_ITEM}
                  disabled={!canRedo}
                  onClick={inMore(redo)}
                >
                  <Redo2 size={15} aria-hidden="true" />
                  Refazer
                </button>
                <button
                  type="button"
                  className={MORE_ITEM}
                  onClick={inMore(() => {
                    openExportDialog()
                  })}
                >
                  <Download size={15} aria-hidden="true" />
                  Exportar
                </button>
              </>
            )}
            <button type="button" className={MORE_ITEM} onClick={inMore(props.onImport)}>
              <Upload size={15} aria-hidden="true" />
              Importar (substituir)
            </button>
            <button
              type="button"
              className={MORE_ITEM}
              onClick={inMore(() => {
                setShortcutsOpen(true)
              })}
            >
              <CircleHelp size={15} aria-hidden="true" />
              Atalhos de teclado
            </button>
          </div>
        </Popover>
      )}
      <UserMenu
        variant="avatar"
        onShortcuts={() => {
          setShortcutsOpen(true)
        }}
      />
    </header>
  )
}
