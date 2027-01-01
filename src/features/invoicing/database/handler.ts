import { DatabaseError } from './protocol'
import type {
  DatabaseErrorKind,
  DatabaseOperations,
  DatabaseRequest,
  DatabaseResponse,
} from './protocol'

/**
 * SQLite's own error, which carries its result code, such as for a broken
 * constraint. Drizzle wraps it as the cause of its query error.
 */
function sqliteErrorIn(error: unknown): Error | undefined {
  for (let current = error; current instanceof Error; current = current.cause)
    if (current.name === 'SQLite3Error') return current
  return undefined
}

function describe(error: unknown): {
  kind: DatabaseErrorKind
  message: string
  code?: number
} {
  if (error instanceof DatabaseError)
    return {
      kind: error.kind,
      message: error.message,
      ...(error.code === undefined ? {} : { code: error.code }),
    }
  const sqlite = sqliteErrorIn(error)
  if (sqlite) {
    const code = (sqlite as { resultCode?: unknown }).resultCode
    return {
      kind: 'storage',
      message: sqlite.message,
      ...(typeof code === 'number' ? { code } : {}),
    }
  }
  return {
    kind: 'defect',
    message: error instanceof Error ? error.message : String(error),
  }
}

/** Answers one request message; every failure becomes an error response. */
export function createRequestHandler(operations: DatabaseOperations) {
  return async function handle(
    request: DatabaseRequest,
  ): Promise<DatabaseResponse> {
    try {
      if (!Object.hasOwn(operations, request.operation))
        throw new Error(`Unknown database operation ${request.operation}.`)
      // The page's client sends each operation's own input type.
      const run = operations[request.operation] as (
        input: unknown,
      ) => Promise<unknown>
      return { id: request.id, result: await run(request.input) }
    } catch (error) {
      const described = describe(error)
      if (described.kind === 'defect')
        console.error('Database operation failed.', error)
      return { id: request.id, error: described }
    }
  }
}
