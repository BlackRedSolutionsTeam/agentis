import { motion } from 'motion/react'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import { useEffectsLevel, variants } from '@/shared/motion'
import { NewsMeta } from './NewsBadge'
import { isThisWeek, latestNews, newsPath } from './news'

const HIGHLIGHTS = 3

const list = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.05 } },
}

export function NewsHighlights({ now }: { now: number }) {
  const reduced = useEffectsLevel() === 'reduced'
  const items = latestNews(HIGHLIGHTS)
  const fresh = items.some((item) => isThisWeek(item, now))

  return (
    <section aria-labelledby="news-title" className="flex flex-col gap-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 id="news-title" className="font-display text-base font-semibold tracking-tight">
            Novidades
          </h2>
          <p className="text-text-2 text-[13px]">
            {fresh ? 'O que mudou no Agentis nesta semana' : 'As últimas mudanças no Agentis'}
          </p>
        </div>
        <Link
          to={newsPath()}
          className="text-text-2 hover:text-text inline-flex h-8 items-center gap-1 rounded-md px-2 text-[13px] font-medium transition-colors duration-(--dur-fast) ease-(--ease)"
        >
          Ver todas
          <ChevronRight size={14} aria-hidden="true" />
        </Link>
      </div>
      <motion.ul
        variants={reduced ? variants.reducedFade : list}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-1 gap-3 min-[720px]:grid-cols-3"
      >
        {items.map((item) => (
          <motion.li key={item.id} variants={reduced ? variants.reducedFade : variants.emptyState}>
            <Link
              to={newsPath(item.id)}
              className="bg-surface-1/80 border-border hover:border-border-strong group flex h-full flex-col gap-2.5 rounded-xl border p-4 transition-colors duration-(--dur-fast) ease-(--ease) focus-visible:outline-2 focus-visible:outline-focus"
            >
              <NewsMeta item={item} />
              <h3 className="text-[14px] leading-snug font-semibold">{item.title}</h3>
              <p className="text-text-2 line-clamp-3 flex-1 text-[13px] leading-relaxed">
                {item.summary}
              </p>
              <span className="text-text-2 group-hover:text-text inline-flex items-center gap-1 text-[13px] font-medium transition-colors duration-(--dur-fast)">
                Ler mais
                <ChevronRight
                  size={14}
                  className="transition-transform duration-(--dur-fast) group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </span>
            </Link>
          </motion.li>
        ))}
      </motion.ul>
    </section>
  )
}
