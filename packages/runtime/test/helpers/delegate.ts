import fs from 'node:fs'
import { afterEach, beforeEach, describe } from 'vitest'
import { createSandbox, type RunResult, type Sandbox } from './sandbox'

export const posix = describe.skipIf(process.platform === 'win32')

export let box: Sandbox
export let env: Record<string, string>

export function sessionsBox(config: Parameters<typeof createSandbox>[0] = {}): void {
  box = createSandbox({ modo: 'sessoes', ...config })
  env = box.installFakeCli()
}

export function useDelegateSandbox(): void {
  beforeEach(() => sessionsBox())
  afterEach(async () => {
    const dir = box.trusted('delegacoes')
    if (fs.existsSync(dir)) {
      for (const name of fs.readdirSync(dir)) box.run(['delegar', 'cancelar', name], { env })
      await new Promise((resolve) => setTimeout(resolve, 600))
    }
    box.cleanup()
  }, 60_000)
}

export function task(name: string, text: string): string {
  box.write(`.agentis/tarefas/${name}.md`, text)
  return `.agentis/tarefas/${name}.md`
}

export function start(
  slug: string,
  text: string,
  extra: string[] = [],
  extraEnv: Record<string, string | undefined> = {},
): RunResult & { id: string } {
  const file = task(`t-${Math.random().toString(36).slice(2)}`, text)
  const result = box.run(['delegar', 'iniciar', slug, '--raiz', '--arquivo', file, ...extra], {
    env: { ...env, ...extraEnv },
  })
  return { ...result, id: /delegacao: (g-[a-z2-7]+)/.exec(result.stdout)?.[1] ?? '' }
}

export async function finish(id: string, seconds = 60): Promise<RunResult> {
  const limit = Date.now() + seconds * 1000
  for (;;) {
    const result = await box.runAsync(['delegar', 'esperar', id, '--segundos', '5'], { env })
    if (result.code !== 20 || Date.now() > limit) return result
  }
}

export function estado(id: string): Record<string, unknown> {
  return JSON.parse(
    fs.readFileSync(box.trusted('delegacoes', id, 'estado.json'), 'utf8'),
  ) as Record<string, unknown>
}

export function logs(): {
  tool: string
  argv: string[]
  stdin: string
  pid: number
  env: Record<string, string>
}[] {
  return box.fakeLogs(env) as never
}

export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

export async function until(check: () => boolean, ms: number): Promise<boolean> {
  const limit = Date.now() + ms
  while (Date.now() < limit) {
    if (check()) return true
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
  return check()
}
