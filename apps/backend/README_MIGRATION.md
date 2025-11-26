# Database Migration: Pause Fields

## Quick Start

If you encounter the error: **"column 'paused_by' of relation 'games' does not exist"**

Run the following command to fix it:

```bash
cd apps/backend
pnpm db:migrate
```

## What This Does

The migration adds pause/resume functionality to games by:

1. **Adding `paused` status** to the `game_status` enum
2. **Adding `paused_by` column** - References the user who paused the game
3. **Adding `paused_at` column** - Timestamp when the game was paused
4. **Creating indexes** - For optimized queries on pause-related fields

## Migration Files

- `drizzle/0002_add_pause_fields.sql` - SQL migration script
- `drizzle/meta/0002_snapshot.json` - Schema snapshot after migration
- `drizzle/meta/_journal.json` - Migration journal (tracks applied migrations)

## Verification

After running the migration, you can verify it worked:

```sql
-- Check the games table columns
\d games

-- Should show:
-- paused_by  | uuid      |
-- paused_at  | timestamp |
```

## Troubleshooting

### Migration already applied

If you see "column already exists" errors, the migration has already been applied. This is safe to ignore.

### DATABASE_URL not set

Create a `.env` file with your database connection string:

```env
DATABASE_URL=postgresql://user:password@host:port/database
```

### Permission denied

Ensure your database user has permissions to:

- ALTER TYPE (for enum modification)
- ALTER TABLE (for adding columns)
- CREATE INDEX (for performance indexes)

## Related Documentation

- See `/MIGRATION_GUIDE.md` for detailed migration information
- See `/BUGFIX_SUMMARY.md` for context on why this migration is needed
- See `/IMPLEMENTATION_SUMMARY.md` for full pause functionality documentation
