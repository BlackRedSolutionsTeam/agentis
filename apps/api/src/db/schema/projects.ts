import { sql } from 'drizzle-orm'
import {
  check,
  doublePrecision,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import type { AgentColor } from '@agentis/core'
import { users } from './auth'

export const projects = pgTable(
  'projects',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    nameKey: text('name_key').notNull(),
    color: text('color').$type<AgentColor>().notNull(),
    position: doublePrecision('position').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [
    check('projects_name_length', sql`char_length(${table.name}) between 1 and 80`),
    check(
      'projects_color',
      sql`${table.color} in ('red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan')`,
    ),
    uniqueIndex('projects_owner_name_idx')
      .on(table.ownerId, table.nameKey)
      .where(sql`${table.deletedAt} is null`),
    index('projects_owner_position_idx')
      .on(table.ownerId, table.position)
      .where(sql`${table.deletedAt} is null`),
    index('projects_deleted_at_idx')
      .on(table.deletedAt)
      .where(sql`${table.deletedAt} is not null`),
  ],
)
