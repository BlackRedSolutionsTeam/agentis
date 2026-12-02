import { motion } from 'motion/react'
import { Plug, Radio, Sparkles, Terminal } from 'lucide-react'
import { Link } from 'react-router'
import { variants } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'

const BLIPS = [
  { left: '68%', top: '30%', delay: '0.4s', color: '#22d3ee' },
  { left: '30%', top: '62%', delay: '1.6s', color: '#a78bfa' },
  { left: '58%', top: '72%', delay: '2.6s', color: '#f472b6' },
]

const STEPS = [
  {
    icon: Plug,
    title: 'Conecte a IA',
    text: 'Crie um token em Conectar IA e ligue o Claude Code (ou outro cliente MCP) ao Agentis.',
    to: '/app/conta/ia',
  },
  {
    icon: Terminal,
    title: 'Rode um time',
    text: 'Peça para a IA usar um time, como /agentis:meu-time. Ela abre a sala sozinha.',
    to: null,
  },
  {
    icon: Radio,
    title: 'Acompanhe aqui',
    text: 'Cada agente acionado, cada etapa e o resumo final aparecem nesta página na hora.',
    to: null,
  },
] as const

interface EmptyRoomProps {
  reduced: boolean
  demoPending: boolean
  onDemo: () => void
}

export function EmptyRoom({ reduced, demoPending, onDemo }: EmptyRoomProps) {
  return (
    <motion.div
      variants={reduced ? variants.reducedFade : variants.emptyState}
      initial="hidden"
      animate="visible"
      className="live-stage border-border relative flex flex-col items-center overflow-hidden rounded-2xl border px-6 pt-10 pb-8 text-center"
    >
      <div className="live-aurora" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <div className="live-grid" aria-hidden="true" />

      <div className="relative size-[220px]" aria-hidden="true">
        {[1, 0.72, 0.44].map((scale) => (
          <span
            key={scale}
            className="live-radar-ring absolute rounded-full"
            style={{ inset: `${((1 - scale) / 2) * 100}%` }}
          />
        ))}
        <span className="live-radar absolute inset-0 rounded-full" />
        {BLIPS.map((blip) => (
          <span
            key={blip.left}
            className="live-blip absolute size-2.5 rounded-full"
            style={{
              left: blip.left,
              top: blip.top,
              background: blip.color,
              boxShadow: `0 0 14px 3px ${blip.color}`,
              animationDelay: blip.delay,
            }}
          />
        ))}
        <div className="absolute inset-0 grid place-items-center">
          <div className="live-node-core grid size-16 place-items-center rounded-full p-[2px] shadow-[0_0_44px_-6px_rgb(167_139_250/0.7)]">
            <div className="bg-canvas grid size-full place-items-center rounded-full">
              <Sparkles size={24} className="text-skill" />
            </div>
          </div>
        </div>
      </div>

      <h2 className="font-display relative mt-6 text-xl font-semibold tracking-tight">
        A sala está em silêncio
      </h2>
      <p className="text-text-2 relative mt-1.5 max-w-md text-[13px] leading-relaxed">
        Quando uma IA rodar um time do Agentis, ela entra aqui e narra o trabalho: quais agentes
        acionou, o que cada um está fazendo e o resultado.
      </p>
      <Button
        variant="accent"
        className="relative mt-5 h-10 px-4"
        disabled={demoPending}
        onClick={onDemo}
      >
        <Sparkles size={15} aria-hidden="true" />
        {demoPending ? 'Preparando…' : 'Ver uma simulação'}
      </Button>

      <ol className="relative mt-9 grid w-full max-w-3xl gap-3 text-left sm:grid-cols-3">
        {STEPS.map((step, index) => {
          const Icon = step.icon
          const body = (
            <>
              <span className="text-text-3 font-mono text-[10.5px] tracking-widest">
                PASSO {index + 1}
              </span>
              <span className="flex items-center gap-2 text-[13px] font-semibold">
                <Icon size={15} className="text-agent" aria-hidden="true" />
                {step.title}
              </span>
              <span className="text-text-2 text-[12px] leading-snug">{step.text}</span>
            </>
          )
          return (
            <li key={step.title}>
              {step.to === null ? (
                <div className="bg-surface-1/70 border-border flex h-full flex-col gap-1.5 rounded-xl border p-4 backdrop-blur">
                  {body}
                </div>
              ) : (
                <Link
                  to={step.to}
                  className="bg-surface-1/70 border-border hover:border-agent/50 flex h-full flex-col gap-1.5 rounded-xl border p-4 backdrop-blur transition-colors duration-(--dur-fast)"
                >
                  {body}
                </Link>
              )}
            </li>
          )
        })}
      </ol>
    </motion.div>
  )
}
