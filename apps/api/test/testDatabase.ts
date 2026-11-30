const DEFAULT_TEST_URL = 'postgres://agentis:agentis@127.0.0.1:5432/agentis_test'

export function testDatabaseUrl(): string {
  return process.env.DATABASE_URL_TEST ?? DEFAULT_TEST_URL
}

export function testDatabaseName(): string {
  const name = new URL(testDatabaseUrl()).pathname.slice(1)
  if (!/^[a-z][a-z0-9_]*_test$/.test(name)) {
    throw new Error(`O banco de teste precisa terminar em _test (recebi "${name}").`)
  }
  return name
}

export function adminDatabaseUrl(): string {
  const url = new URL(testDatabaseUrl())
  url.pathname = '/postgres'
  return url.toString()
}
