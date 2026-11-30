const DEFAULT_CLIENT = 'mcp-client'
const MAX_LENGTH = 60

export function clientNameFromUserAgent(userAgent: string | undefined): string {
  const product = userAgent?.trim().split(/\s/)[0] ?? ''
  const name = product.replace(/[^\w./-]/g, '').slice(0, MAX_LENGTH)
  return name === '' ? DEFAULT_CLIENT : name
}
