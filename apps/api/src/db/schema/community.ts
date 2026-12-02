import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core'
import { users } from './auth'
import { workflows } from './workflows'

export const communityListings = pgTable(
  'community_listings',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    workflowId: uuid('workflow_id')
      .notNull()
      .unique('community_listings_workflow_id_unique')
      .references((): AnyPgColumn => workflows.id, { onDelete: 'cascade' }),
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    shared: boolean('shared').notNull().default(true),
    sharedAt: timestamp('shared_at', { withTimezone: true }).notNull().defaultNow(),
    unsharedAt: timestamp('unshared_at', { withTimezone: true }),
    starCount: integer('star_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('community_listings_star_count', sql`${table.starCount} >= 0`),
    index('community_listings_shared_stars_idx').on(
      table.shared,
      table.starCount.desc(),
      table.sharedAt.desc(),
    ),
  ],
)

export const communityStars = pgTable(
  'community_stars',
  {
    listingId: uuid('listing_id')
      .notNull()
      .references(() => communityListings.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ name: 'community_stars_pk', columns: [table.listingId, table.userId] }),
    index('community_stars_user_idx').on(table.userId),
  ],
)
