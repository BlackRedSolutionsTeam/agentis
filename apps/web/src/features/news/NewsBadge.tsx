import { cn } from '@/shared/ui/cn'
import { formatNewsDate, NEWS_KIND_LABEL, type NewsItem, type NewsKind } from './news'

const KIND_CLASS: Record<NewsKind, string> = {
  novo: 'bg-agent/15 text-agent',
  melhoria: 'bg-ok/15 text-ok',
  correcao: 'bg-warn/15 text-warn',
}

export function NewsMeta({ item }: { item: NewsItem }) {
  return (
    <p className="flex flex-wrap items-center gap-2.5 text-xs">
      <span className={cn('rounded-md px-2 py-0.5 font-semibold', KIND_CLASS[item.kind])}>
        {NEWS_KIND_LABEL[item.kind]}
      </span>
      <time dateTime={item.date} className="text-text-3">
        {formatNewsDate(item.date)}
      </time>
    </p>
  )
}
