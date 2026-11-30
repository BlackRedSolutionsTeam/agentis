import { useState } from 'react'
import { avatarGradient, initialsOf } from './avatarColors'
import { cn } from './cn'

interface AvatarProps {
  name: string
  email: string
  image?: string | null
  size?: 28 | 36 | 72
  className?: string
}

const TEXT_SIZE: Record<number, string> = {
  28: 'text-[11px]',
  36: 'text-[13px]',
  72: 'text-[26px]',
}

export function Avatar({ name, email, image, size = 36, className }: AvatarProps) {
  const [failed, setFailed] = useState<string | null>(null)
  const showImage = image !== undefined && image !== null && image !== '' && failed !== image
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        background: showImage ? undefined : avatarGradient(email === '' ? name : email),
      }}
      className={cn(
        'font-display text-on-accent inline-grid shrink-0 place-items-center overflow-hidden rounded-full font-semibold select-none',
        TEXT_SIZE[size],
        className,
      )}
    >
      {showImage ? (
        <img
          src={image}
          alt=""
          referrerPolicy="no-referrer"
          width={size}
          height={size}
          onError={() => {
            setFailed(image)
          }}
          className="size-full object-cover"
        />
      ) : (
        initialsOf(name, email)
      )}
    </span>
  )
}
