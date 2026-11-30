import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useState } from 'react'
import { useConfig } from '@/shared/api/useConfig'
import { DURATION } from '@/shared/motion'
import { CopyButton } from '@/shared/ui/CopyButton'
import { Tabs } from '@/shared/ui/Tabs'
import { buildSnippets, resolveMcpUrl, type ClientId } from './snippets'

const TAB_KEY = 'agentis:v1:mcp-client-tab'
const TOKEN_MASK = '••••••••••••'

function readTab(): ClientId {
  try {
    const stored = window.localStorage.getItem(TAB_KEY)
    return stored === 'cursor' || stored === 'codex' || stored === 'claude-desktop'
      ? stored
      : 'claude-code'
  } catch {
    return 'claude-code'
  }
}

function writeTab(value: ClientId): void {
  try {
    window.localStorage.setItem(TAB_KEY, value)
  } catch {
    return
  }
}

interface ClientTabsProps {
  token: string | null
}

export function ClientTabs({ token }: ClientTabsProps) {
  const { config } = useConfig()
  const [tab, setTab] = useState<ClientId>(readTab)
  const url = resolveMcpUrl(config.mcpUrl, window.location.origin)
  const snippets = useMemo(() => buildSnippets({ url, token }), [url, token])
  const current = snippets.find((item) => item.id === tab) ?? snippets[0]
  if (current === undefined) return null
  const shownText = token === null ? current.text : current.text.replaceAll(token, TOKEN_MASK)

  return (
    <div className="flex flex-col gap-3">
      <Tabs
        label="Cliente de IA"
        value={tab}
        tabs={snippets.map((item) => ({ id: item.id, label: item.label }))}
        onChange={(next) => {
          setTab(next)
          writeTab(next)
        }}
        className="-mx-1 overflow-x-auto px-0"
      />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={current.id}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: DURATION.swap } }}
          exit={{ opacity: 0, transition: { duration: DURATION.fast } }}
          className="flex flex-col gap-2"
        >
          <div className="bg-surface-2 border-border overflow-hidden rounded-lg border">
            <div className="border-border flex items-center justify-between gap-2 border-b px-3 py-1.5">
              <span className="text-text-3 font-mono text-[11px]">{current.file}</span>
              <CopyButton getText={() => current.text} variant="ghost" className="h-8" />
            </div>
            <pre className="p-3 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap">
              <code>{shownText}</code>
            </pre>
          </div>
          {current.note !== null && <p className="text-text-3 text-xs">{current.note}</p>}
          <p className="text-text-3 text-xs">
            Para conferir, peça à IA: «liste meus workflows no Agentis».
          </p>
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
