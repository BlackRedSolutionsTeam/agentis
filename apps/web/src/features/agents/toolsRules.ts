export function isAddToolKey(key: string): boolean {
  return key === 'Enter' || key === ','
}

export function appendTool(tools: readonly string[], raw: string): string[] | null {
  const name = raw.trim()
  if (name.length === 0 || tools.includes(name)) return null
  return [...tools, name]
}
