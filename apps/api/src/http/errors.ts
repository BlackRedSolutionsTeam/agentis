import type { ErrorHandler, NotFoundHandler } from 'hono'
import type { AppEnv } from './context'
import type { Logger } from '../logger'
import { ProblemError, notFound, problemResponse, requestIdOf } from './problem'

function describeFailure(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { kind: typeof error }
  const code: unknown = Reflect.get(error, 'code')
  const isDatabase = error.name === 'PostgresError' || error.name === 'DrizzleQueryError'
  return {
    name: error.name,
    ...(typeof code === 'string' ? { code } : {}),
    ...(isDatabase ? {} : { message: error.message.slice(0, 300) }),
  }
}

export function createErrorHandler(logger: Logger): ErrorHandler<AppEnv> {
  return (error, context) => {
    if (error instanceof ProblemError) return problemResponse(context, error)
    logger.error('Erro não tratado', {
      requestId: requestIdOf(context),
      path: context.req.path,
      ...describeFailure(error),
    })
    return problemResponse(
      context,
      new ProblemError('internal', 'Algo deu errado. Informe o código da requisição ao suporte.'),
    )
  }
}

export function createNotFoundHandler(): NotFoundHandler<AppEnv> {
  return (context) => problemResponse(context, notFound('Rota não encontrada.'))
}
