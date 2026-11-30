import { describe, expect, it } from 'vitest'
import { allowedMcpHosts, loadEnv } from './env'

const base = {
  DATABASE_URL: 'postgres://x',
  BETTER_AUTH_SECRET: 'x'.repeat(40),
  BETTER_AUTH_URL: 'http://localhost:5173',
  WEB_ORIGIN: 'http://localhost:5173',
}

describe('hosts permitidos do MCP', () => {
  it('em dev inclui o host do site (o proxy do Vite repassa o Host original)', () => {
    const hosts = allowedMcpHosts(loadEnv(base))
    expect(hosts).toEqual(
      expect.arrayContaining([
        'localhost:3000',
        '127.0.0.1:3000',
        'localhost:5173',
        '127.0.0.1:5173',
      ]),
    )
  })

  it('em produção inclui só o host configurado e o do site', () => {
    const hosts = allowedMcpHosts(
      loadEnv({
        ...base,
        NODE_ENV: 'production',
        MAIL_DRIVER: 'memory',
        WEB_ORIGIN: 'https://app.example.com',
        BETTER_AUTH_URL: 'https://app.example.com',
        MCP_ALLOWED_HOSTS: 'api.example.com',
      }),
    )
    expect(hosts).toEqual(['api.example.com', 'app.example.com'])
  })

  it('lista vazia continua desligando a checagem', () => {
    expect(allowedMcpHosts(loadEnv({ ...base, MCP_ALLOWED_HOSTS: ' , ' }))).toEqual([])
  })
})
