import { AnimatePresence, motion } from 'motion/react'
import { ChevronRight, File, Folder, FolderOpen } from 'lucide-react'
import { useState } from 'react'
import { DURATION, EASE } from '@/shared/motion'
import { cn } from '@/shared/ui/cn'
import { type FileTreeNode, formatBytes } from '@agentis/core/export'

interface FileTreeProps {
  nodes: readonly FileTreeNode[]
  highlighted: ReadonlySet<string>
  selectedPath: string | null
  onSelectFile: (path: string) => void
}

interface LevelProps extends FileTreeProps {
  depth: number
  collapsed: ReadonlySet<string>
  onToggle: (path: string) => void
}

const ROW_MOTION = {
  initial: { opacity: 0, height: 0 },
  animate: {
    opacity: 1,
    height: 'auto',
    transition: { duration: DURATION.base, ease: EASE.standard },
  },
  exit: { opacity: 0, height: 0, transition: { duration: DURATION.fast, ease: EASE.exit } },
} as const

function TreeLevel({
  nodes,
  depth,
  collapsed,
  onToggle,
  highlighted,
  selectedPath,
  onSelectFile,
}: LevelProps) {
  return (
    <AnimatePresence initial={false}>
      {nodes.map((node) => {
        const isDirectory = node.kind === 'directory'
        const open = isDirectory && !collapsed.has(node.path)
        return (
          <motion.li
            key={node.path}
            {...ROW_MOTION}
            className="overflow-hidden"
            role="treeitem"
            aria-expanded={isDirectory ? open : undefined}
            aria-selected={!isDirectory ? selectedPath === node.path : undefined}
          >
            <button
              type="button"
              onClick={() => {
                if (isDirectory) onToggle(node.path)
                else onSelectFile(node.path)
              }}
              style={{ paddingLeft: 8 + depth * 14 }}
              className={cn(
                'hover:bg-surface-3 flex h-7 w-full items-center gap-1.5 rounded-sm pr-2 text-left font-mono text-xs transition-colors duration-(--dur-fast)',
                highlighted.has(node.path) && 'tree-new',
                selectedPath === node.path && 'bg-surface-3 text-text',
              )}
            >
              {isDirectory ? (
                <ChevronRight
                  size={12}
                  aria-hidden="true"
                  className={cn(
                    'text-text-3 shrink-0 transition-transform duration-(--dur-fast) ease-(--ease)',
                    open && 'rotate-90',
                  )}
                />
              ) : (
                <span className="w-3 shrink-0" />
              )}
              {isDirectory ? (
                open ? (
                  <FolderOpen size={14} className="text-agent shrink-0" aria-hidden="true" />
                ) : (
                  <Folder size={14} className="text-agent shrink-0" aria-hidden="true" />
                )
              ) : (
                <File size={14} className="text-text-3 shrink-0" aria-hidden="true" />
              )}
              <span className={cn('flex-1 truncate', isDirectory ? 'text-text' : 'text-text-2')}>
                {node.name}
              </span>
              <span className="tabular text-text-3 shrink-0 text-[11px]">
                {formatBytes(node.bytes)}
              </span>
            </button>
            {isDirectory && (
              <AnimatePresence initial={false}>
                {open && (
                  <motion.ul
                    key="children"
                    role="group"
                    {...ROW_MOTION}
                    className="overflow-hidden"
                  >
                    <TreeLevel
                      nodes={node.children}
                      depth={depth + 1}
                      collapsed={collapsed}
                      onToggle={onToggle}
                      highlighted={highlighted}
                      selectedPath={selectedPath}
                      onSelectFile={onSelectFile}
                    />
                  </motion.ul>
                )}
              </AnimatePresence>
            )}
          </motion.li>
        )
      })}
    </AnimatePresence>
  )
}

export function FileTree(props: FileTreeProps) {
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set())

  function toggle(path: string): void {
    setCollapsed((previous) => {
      const next = new Set(previous)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

  return (
    <ul role="tree" aria-label="Arquivos que serão gerados" className="flex flex-col">
      <TreeLevel {...props} depth={0} collapsed={collapsed} onToggle={toggle} />
    </ul>
  )
}
