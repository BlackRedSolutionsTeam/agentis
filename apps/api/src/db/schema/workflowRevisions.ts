import { sql } from 'drizzle-orm'
import {
  check,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'
import { users } from './auth'
import { workflows, type LastEditSource } from './workflows'

export const workflowRevisions = pgTable(
  'workflow_revisions',
  {
    workflowId: uuid('workflow_id')
      .notNull()
      .references(() => workflows.id, { onDelete: 'cascade' }),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    revision: integer('revision').notNull(),
    document: jsonb('document').notNull(),
    documentVersion: smallint('document_version').notNull(),
    source: text('source').$type<LastEditSource>().notNull(),
    clientName: text('client_name'),
    summary: text('summary').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.workflowId, table.revision] }),
    check('workflow_revisions_revision_positive', sql`${table.revision} >= 1`),
    check('workflow_revisions_summary_length', sql`char_length(${table.summary}) <= 300`),
  ],
)
