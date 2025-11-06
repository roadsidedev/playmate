#!/bin/bash

# Onchain Checkers - Farcaster Mini App Setup Script
# This script helps you set up the Farcaster integration

set -e

echo "🎮 Onchain Checkers - Farcaster Mini App Setup"
echo "=============================================="
echo ""

# Check Node version
NODE_VERSION=$(node --version | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -lt 22 ]; then
  echo "❌ Error: Node.js 22.11.0+ is required"
  echo "   Current version: $(node --version)"
  echo "   Please upgrade Node.js: https://nodejs.org/"
  exit 1
fi

echo "✅ Node.js version: $(node --version)"
echo ""

# Check if .env.local exists
if [ ! -f .env.local ]; then
  echo "📝 Creating .env.local from template..."
  cp .env.example .env.local
  echo "⚠️  Please edit .env.local and add your credentials:"
  echo "   - NEXT_PUBLIC_FARCASTER_FID"
  echo "   - FARCASTER_PRIVATE_KEY"
  echo "   - NEXT_PUBLIC_APP_DOMAIN"
  echo ""
  echo "Then run this script again."
  exit 0
fi

# Check if credentials are filled
if grep -q "your-farcaster-fid-here" .env.local; then
  echo "⚠️  .env.local still contains placeholder values"
  echo "   Please edit .env.local and add your real credentials"
  exit 1
fi

echo "✅ Environment variables configured"
echo ""

# Install dependencies
echo "📦 Installing dependencies..."
pnpm install
echo ""

# Build packages
echo "🔨 Building packages..."
pnpm build
echo ""

# Generate account association signature
echo "🔐 Generating Farcaster account association signature..."
echo ""
pnpm tsx scripts/generate-farcaster-signature.ts
echo ""

echo "=============================================="
echo "✅ Farcaster integration setup complete!"
echo ""
echo "📋 Next steps:"
echo "   1. Copy the three FARCASTER_ACCOUNT_ASSOCIATION_* variables above"
echo "   2. Add them to your Vercel project environment variables"
echo "   3. Deploy to production: vercel --prod"
echo "   4. Run database migration on production"
echo "   5. Test the integration!"
echo ""
echo "📚 For detailed instructions, see:"
echo "   - FARCASTER_INTEGRATION_GUIDE.md"
echo "   - FARCASTER_INTEGRATION_SUMMARY.md"
echo ""
