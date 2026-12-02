import { motion } from 'motion/react'
import { useEffect } from 'react'
import { useLocation } from 'react-router'
import { useEffectsLevel, variants } from '@/shared/motion'
import { cn } from '@/shared/ui/cn'
import { NewsMeta } from './NewsBadge'
import { sortedNews } from './news'

const list = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.04 } },
}

export function NewsPage() {
  const reduced = useEffectsLevel() === 'reduced'
  const { hash } = useLocation()
  const target = decodeURIComponent(hash.replace(/^#/, ''))
  const items = sortedNews()

  useEffect(() => {
    if (target === '') return
    const element = document.getElementById(target)
    element?.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' })
    element?.focus({ preventScroll: true })
  }, [target, reduced])

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 pt-6 pb-28 md:px-6 md:pb-10 lg:px-8">
      <header>
        <h1 className="font-display text-2xl font-semibold tracking-tight">Novidades</h1>
        <p className="text-text-2 mt-0.5 text-[13px]">As últimas mudanças no Agentis</p>
      </header>
      <motion.ol
        variants={reduced ? variants.reducedFade : list}
        initial="hidden"
        animate="visible"
        className="flex flex-col gap-3"
      >
        {items.map((item) => (
          <motion.li key={item.id} variants={reduced ? variants.reducedFade : variants.emptyState}>
            <article
              id={item.id}
              tabIndex={-1}
              aria-labelledby={`${item.id}-title`}
              className={cn(
                'bg-surface-1/80 border-border flex scroll-mt-6 flex-col gap-3 rounded-xl border p-5 outline-none transition-colors duration-(--dur) ease-(--ease)',
                target === item.id && 'border-agent/50',
              )}
            >
              <NewsMeta item={item} />
              <h2 id={`${item.id}-title`} className="text-base leading-snug font-semibold">
                {item.title}
              </h2>
              {item.body.map((paragraph) => (
                <p key={paragraph} className="text-text-2 text-[13px] leading-relaxed">
                  {paragraph}
                </p>
              ))}
            </article>
          </motion.li>
        ))}
      </motion.ol>
    </div>
  )
}
