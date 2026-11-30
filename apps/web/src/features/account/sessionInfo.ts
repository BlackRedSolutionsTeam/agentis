export function describeUserAgent(userAgent: string | null | undefined): string {
  const text = userAgent ?? ''
  if (text === '') return 'Dispositivo desconhecido'
  const browser = /Edg\//.test(text)
    ? 'Edge'
    : /OPR\//.test(text)
      ? 'Opera'
      : /Firefox\//.test(text)
        ? 'Firefox'
        : /Chrome\//.test(text)
          ? 'Chrome'
          : /Safari\//.test(text)
            ? 'Safari'
            : 'Navegador'
  const system = /iPhone|iPad/.test(text)
    ? 'iOS'
    : /Android/.test(text)
      ? 'Android'
      : /Mac OS X/.test(text)
        ? 'macOS'
        : /Windows/.test(text)
          ? 'Windows'
          : /Linux/.test(text)
            ? 'Linux'
            : null
  return system === null ? browser : `${browser} em ${system}`
}

export function maskIp(ip: string | null | undefined): string {
  if (ip === null || ip === undefined || ip === '') return 'IP oculto'
  if (ip.includes(':')) {
    const groups = ip.split(':').filter((group) => group !== '')
    return `${groups.slice(0, 2).join(':')}:…`
  }
  const parts = ip.split('.')
  return parts.length === 4 ? `${parts[0]}.${parts[1]}.•.•` : 'IP oculto'
}
