import { Link } from 'react-router'
import { Logo } from '@/shared/ui/Logo'

export function NotFoundPage() {
  return (
    <div className="bg-void flex h-full flex-col items-center justify-center gap-4 px-4 text-center">
      <Logo size={40} />
      <h1 className="font-display text-xl font-semibold">Página não encontrada</h1>
      <p className="text-text-2 text-[13px]">O endereço não existe ou foi movido.</p>
      <Link
        to="/app"
        className="bg-agent text-on-accent inline-flex h-10 items-center rounded-md px-4 text-[13px] font-[550]"
      >
        Ir para o painel
      </Link>
    </div>
  )
}
