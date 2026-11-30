export type NavKey = 'workflows' | 'ia' | 'conta'

export type RouteGroup = 'auth' | 'app' | 'canvas'

export function navKeyOf(pathname: string): NavKey {
  if (pathname === '/app/conta/ia') return 'ia'
  if (pathname.startsWith('/app/conta')) return 'conta'
  return 'workflows'
}

export function routeGroupOf(pathname: string): RouteGroup {
  if (pathname.startsWith('/app/w/')) return 'canvas'
  if (pathname.startsWith('/app')) return 'app'
  return 'auth'
}

export function pageKeyOf(pathname: string): string {
  return pathname.startsWith('/app/conta') ? 'conta' : 'workflows'
}

export function workflowPath(id: string): string {
  return `/app/w/${encodeURIComponent(id)}`
}
