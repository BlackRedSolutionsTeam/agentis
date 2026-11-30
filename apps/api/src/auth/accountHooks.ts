import { and, eq } from 'drizzle-orm'
import type { Database } from '../db/client'
import { accounts, sessions, users } from '../db/schema'

const CREDENTIAL_PROVIDER = 'credential'

export async function discardUnverifiedPasswordLogin(
  db: Database,
  account: { userId: string; providerId: string },
): Promise<void> {
  if (account.providerId === CREDENTIAL_PROVIDER) return
  const [user] = await db
    .select({ emailVerified: users.emailVerified })
    .from(users)
    .where(eq(users.id, account.userId))
  if (user === undefined || user.emailVerified) return
  await db.transaction(async (tx) => {
    await tx
      .delete(accounts)
      .where(and(eq(accounts.userId, account.userId), eq(accounts.providerId, CREDENTIAL_PROVIDER)))
    await tx.delete(sessions).where(eq(sessions.userId, account.userId))
  })
}
