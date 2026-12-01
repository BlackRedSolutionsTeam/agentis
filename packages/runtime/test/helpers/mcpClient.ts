import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { cleanEnv } from './sandbox'

export interface RpcMessage {
  jsonrpc: string
  id?: number | string | null
  result?: Record<string, unknown>
  error?: { code: number; message: string }
}

export class McpClient {
  private readonly child: ChildProcessWithoutNullStreams
  private buffer = ''
  readonly lines: string[] = []
  private readonly waiting = new Map<number | string | null, (message: RpcMessage) => void>()
  private nextId = 1

  constructor(script: string, cwd: string, env: Record<string, string | undefined> = {}) {
    this.child = spawn(process.execPath, [script, 'mcp'], {
      cwd,
      env: cleanEnv(env),
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    this.child.stdout.on('data', (chunk: Buffer) => {
      this.buffer += chunk.toString('utf8')
      let index = this.buffer.indexOf('\n')
      while (index !== -1) {
        const line = this.buffer.slice(0, index)
        this.buffer = this.buffer.slice(index + 1)
        this.lines.push(line)
        const message = JSON.parse(line) as RpcMessage
        const resolve = this.waiting.get(message.id ?? null)
        if (resolve) {
          this.waiting.delete(message.id ?? null)
          resolve(message)
        }
        index = this.buffer.indexOf('\n')
      }
    })
  }

  request(method: string, params?: unknown): Promise<RpcMessage> {
    const id = this.nextId++
    return this.send({ jsonrpc: '2.0', id, method, params }, id)
  }

  notify(method: string, params?: unknown): void {
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`)
  }

  raw(text: string, expectId: number | string | null = null): Promise<RpcMessage> {
    return new Promise((resolve) => {
      this.waiting.set(expectId, resolve)
      this.child.stdin.write(`${text}\n`)
    })
  }

  private send(message: object, id: number): Promise<RpcMessage> {
    return new Promise((resolve) => {
      this.waiting.set(id, resolve)
      this.child.stdin.write(`${JSON.stringify(message)}\n`)
    })
  }

  async call(name: string, args: unknown): Promise<RpcMessage> {
    return this.request('tools/call', { name, arguments: args })
  }

  async close(): Promise<void> {
    await new Promise<void>((resolve) => {
      this.child.on('close', () => resolve())
      this.child.stdin.end()
    })
  }
}
