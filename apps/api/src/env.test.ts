import { describe, expect, it } from 'vitest'
import { allowedMcpHosts, loadEnv, turnstileKeys } from './env'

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

describe('envio de e-mail desativado', () => {
  const production = {
    ...base,
    NODE_ENV: 'production',
    WEB_ORIGIN: 'https://app.example.com',
    BETTER_AUTH_URL: 'https://app.example.com',
  }

  it('aceita MAIL_DRIVER=none em produção sem verificação de e-mail', () => {
    const env = loadEnv({ ...production, MAIL_DRIVER: 'none', REQUIRE_EMAIL_VERIFICATION: 'false' })
    expect(env.MAIL_DRIVER).toBe('none')
  })

  it('recusa MAIL_DRIVER=none quando a verificação de e-mail continua exigida', () => {
    expect(() => loadEnv({ ...production, MAIL_DRIVER: 'none' })).toThrow()
  })

  it('escuta em 127.0.0.1 por padrão e aceita API_HOST', () => {
    expect(loadEnv(base).API_HOST).toBe('127.0.0.1')
    expect(loadEnv({ ...base, API_HOST: '0.0.0.0' }).API_HOST).toBe('0.0.0.0')
  })
})

describe('chaves do Turnstile', () => {
  it('sem chaves o captcha fica desligado', () => {
    expect(turnstileKeys(loadEnv(base))).toBeNull()
  })

  it('liga com as duas chaves', () => {
    const env = loadEnv({ ...base, TURNSTILE_SITE_KEY: 'site', TURNSTILE_SECRET_KEY: 'segredo' })
    expect(turnstileKeys(env)).toEqual({ siteKey: 'site', secretKey: 'segredo' })
  })

  it('uma chave sem a outra é configuração inválida', () => {
    expect(() => loadEnv({ ...base, TURNSTILE_SITE_KEY: 'site' })).toThrow(/TURNSTILE_SECRET_KEY/)
  })
})
