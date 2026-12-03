interface CaptchaBoxProps {
  enabled: boolean
  attach: (element: HTMLDivElement | null) => void
}

export function CaptchaBox({ enabled, attach }: CaptchaBoxProps) {
  if (!enabled) return null
  return (
    <div
      ref={attach}
      aria-label="Verificação de segurança"
      className="lazy-fade-in min-h-[65px] w-full"
    />
  )
}
