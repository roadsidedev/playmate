#!/bin/bash

# Simple migration script - just connects to Railway database and runs SQL

set -e

echo "🚂 Railway Database Migration"
echo "=============================="
echo ""

# Check if psql is installed
if ! command -v psql &> /dev/null; then
    echo "Installing PostgreSQL client..."
    sudo apt-get update -qq
    sudo apt-get install -y postgresql-client
    echo ""
fi

echo "📋 Migration SQL:"
echo "---"
cat apps/backend/drizzle/0002_add_farcaster_profile_fields.sql
echo "---"
echo ""

echo "Getting DATABASE_URL from Railway..."
DATABASE_URL=$(railway variables --json 2>/dev/null | grep -o '"DATABASE_URL":"[^"]*"' | cut -d'"' -f4)

if [ -z "$DATABASE_URL" ]; then
    echo "❌ Could not get DATABASE_URL from Railway"
    echo ""
    echo "Please run this command manually on Railway:"
    echo ""
    echo "railway run psql \$DATABASE_URL -f apps/backend/drizzle/0002_add_farcaster_profile_fields.sql"
    echo ""
    echo "Or get the DATABASE_URL and run:"
    echo "psql \$DATABASE_URL -f apps/backend/drizzle/0002_add_farcaster_profile_fields.sql"
    exit 1
fi

echo "✅ Got DATABASE_URL"
echo ""

read -p "⚠️  Run migration on PRODUCTION database? (yes/no): " confirm

if [ "$confirm" != "yes" ]; then
    echo "❌ Cancelled"
    exit 0
fi

echo ""
echo "🚀 Running migration..."
psql "$DATABASE_URL" -f apps/backend/drizzle/0002_add_farcaster_profile_fields.sql

echo ""
echo "✅ Migration complete!"
echo ""
echo "Verifying changes:"
psql "$DATABASE_URL" -c "\d users"
