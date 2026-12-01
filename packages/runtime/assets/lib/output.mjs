export class AgentisError extends Error {
  constructor(code, message, details) {
    super(message)
    this.code = code
    this.details = details
  }
}

export function fail(code, message, details) {
  throw new AgentisError(code, message, details)
}

export function write(text) {
  process.stdout.write(text.endsWith('\n') ? text : `${text}\n`)
}

export function writeJson(value) {
  process.stdout.write(`${JSON.stringify(value)}\n`)
}

export function writeError(text) {
  process.stderr.write(text.endsWith('\n') ? text : `${text}\n`)
}
