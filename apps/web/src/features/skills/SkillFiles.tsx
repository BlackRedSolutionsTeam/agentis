import { AnimatePresence, motion } from 'motion/react'
import { FilePlus, Trash2 } from 'lucide-react'
import { type SkillFile, FILE_PATH_MESSAGE, LIMITS } from '@agentis/core'
import { DURATION, EASE, SPRING } from '@/shared/motion'
import { Button, IconButton } from '@/shared/ui/Button'
import { DraftField } from '@/shared/ui/Field'

interface SkillFilesProps {
  files: readonly SkillFile[]
  onAdd: () => string | null
  onPath: (fileId: string, path: string) => string | null
  onContent: (fileId: string, content: string) => string | null
  onRemove: (fileId: string) => void
}

export function SkillFiles({ files, onAdd, onPath, onContent, onRemove }: SkillFilesProps) {
  const full = files.length >= LIMITS.filesPerSkill
  return (
    <div className="flex flex-col gap-3">
      <p className="text-text-3 text-xs">
        Arquivos de texto que acompanham a skill, como{' '}
        <span className="font-mono">references/guia.md</span>.{` ${FILE_PATH_MESSAGE}`}
      </p>
      <ul className="flex flex-col gap-3">
        <AnimatePresence initial={false}>
          {files.map((file) => (
            <motion.li
              key={file.id}
              layout
              transition={SPRING.soft}
              initial={{ opacity: 0, height: 0 }}
              animate={{
                opacity: 1,
                height: 'auto',
                transition: { duration: DURATION.base, ease: EASE.standard },
              }}
              exit={{
                opacity: 0,
                height: 0,
                transition: { duration: DURATION.base, ease: EASE.exit },
              }}
              className="overflow-hidden"
            >
              <div className="bg-surface-2/50 border-border flex flex-col gap-3 rounded-lg border p-3">
                <DraftField
                  label="Caminho"
                  value={file.path}
                  mono
                  onCommit={(value) => onPath(file.id, value)}
                  aside={
                    <IconButton
                      label={`Remover ${file.path}`}
                      icon={<Trash2 size={14} aria-hidden="true" />}
                      className="size-6 w-6"
                      onClick={() => {
                        onRemove(file.id)
                      }}
                    />
                  }
                />
                <DraftField
                  label="Conteúdo"
                  value={file.content}
                  multiline
                  mono
                  rows={6}
                  hint={`${file.content.length.toLocaleString('pt-BR')} caracteres`}
                  onCommit={(value) => onContent(file.id, value)}
                />
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <FileLimitNote full={full} onAdd={onAdd} />
    </div>
  )
}

interface FileLimitNoteProps {
  full: boolean
  onAdd: () => string | null
}

function FileLimitNote({ full, onAdd }: FileLimitNoteProps) {
  return (
    <div className="flex flex-col items-start gap-1.5">
      <Button
        variant="secondary"
        disabled={full}
        onClick={() => {
          onAdd()
        }}
      >
        <FilePlus size={14} aria-hidden="true" />
        Adicionar arquivo
      </Button>
      {full && (
        <p className="text-text-3 text-xs">
          Uma skill aceita no máximo {LIMITS.filesPerSkill} arquivos.
        </p>
      )}
    </div>
  )
}
