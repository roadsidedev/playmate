#!/bin/bash

# Script to run Farcaster profile fields migration on production database via Railway

set -e

echo "🚂 Railway Database Migration - Farcaster Profile Fields"
echo "=========================================================="
echo ""

# Check if Railway CLI is installed
if ! command -v railway &> /dev/null; then
    echo "❌ Railway CLI not found. Installing..."
    curl -fsSL https://railway.app/install.sh | sh
    echo ""
fi

# Check if logged in
if ! railway whoami &> /dev/null; then
    echo "🔐 Please login to Railway first..."
    railway login
    echo ""
fi

# Check if linked to project
if [ ! -f .railway.json ] && [ ! -f railway.json ]; then
    echo "🔗 Linking to Railway project..."
    railway link -p 3756fc68-266b-45c9-9c7e-4faab09a8982
    echo ""
fi

echo "📋 Migration SQL:"
echo "---"
cat apps/backend/drizzle/0002_add_farcaster_profile_fields.sql
echo "---"
echo ""

read -p "⚠️  This will modify your PRODUCTION database. Continue? (yes/no): " confirm

if [ "$confirm" != "yes" ]; then
    echo "❌ Migration cancelled."
    exit 0
fi

echo ""
echo "🚀 Running migration via Railway..."
echo ""

# Run the migration
railway run --service backend psql \$DATABASE_URL -f apps/backend/drizzle/0002_add_farcaster_profile_fields.sql

echo ""
echo "✅ Migration completed!"
echo ""
echo "Verify the changes:"
railway run --service backend psql \$DATABASE_URL -c "\\d users"
