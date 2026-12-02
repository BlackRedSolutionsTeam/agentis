export type NavKey = 'workflows' | 'comunidade' | 'ia' | 'conta'

export type RouteGroup = 'auth' | 'app' | 'canvas'

export function navKeyOf(pathname: string): NavKey {
  if (pathname === '/app/conta/ia') return 'ia'
  if (pathname.startsWith('/app/conta')) return 'conta'
  if (pathname === '/app/comunidade' || pathname.startsWith('/app/comunidade/')) return 'comunidade'
  return 'workflows'
}

export function routeGroupOf(pathname: string): RouteGroup {
  if (pathname.startsWith('/app/w/')) return 'canvas'
  if (pathname.startsWith('/app')) return 'app'
  return 'auth'
}

export function pageKeyOf(pathname: string): string {
  if (pathname.startsWith('/app/conta')) return 'conta'
  if (pathname.startsWith('/app/comunidade/')) return 'comunidade-item'
  if (pathname === '/app/comunidade') return 'comunidade'
  return 'workflows'
}

export function workflowPath(id: string): string {
  return `/app/w/${encodeURIComponent(id)}`
}
