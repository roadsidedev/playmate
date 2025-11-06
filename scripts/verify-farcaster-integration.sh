#!/bin/bash

# Script to verify Farcaster Mini App integration is working

echo "🔍 Verifying Farcaster Mini App Integration"
echo "==========================================="
echo ""

# Colors
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

DOMAIN="onchain-checkers.vercel.app"
MANIFEST_URL="https://${DOMAIN}/.well-known/farcaster.json"

echo "📍 Testing manifest endpoint..."
echo "URL: ${MANIFEST_URL}"
echo ""

# Fetch manifest
RESPONSE=$(curl -s "${MANIFEST_URL}")

if [ $? -ne 0 ]; then
    echo -e "${RED}❌ Failed to fetch manifest${NC}"
    exit 1
fi

echo "✅ Manifest endpoint is accessible"
echo ""

# Check if response is valid JSON
if ! echo "${RESPONSE}" | jq . >/dev/null 2>&1; then
    echo -e "${RED}❌ Manifest is not valid JSON${NC}"
    echo "Response: ${RESPONSE}"
    exit 1
fi

echo "✅ Manifest is valid JSON"
echo ""

# Check for accountAssociation
HEADER=$(echo "${RESPONSE}" | jq -r '.accountAssociation.header // empty')
PAYLOAD=$(echo "${RESPONSE}" | jq -r '.accountAssociation.payload // empty')
SIGNATURE=$(echo "${RESPONSE}" | jq -r '.accountAssociation.signature // empty')

echo "📋 Checking account association..."
echo ""

if [ -z "${HEADER}" ] || [ "${HEADER}" == "null" ]; then
    echo -e "${RED}❌ accountAssociation.header is missing or empty${NC}"
    echo -e "${YELLOW}⚠️  Add FARCASTER_ACCOUNT_ASSOCIATION_HEADER to Vercel${NC}"
    HAS_ERROR=1
else
    echo -e "${GREEN}✅ accountAssociation.header: ${HEADER:0:50}...${NC}"
fi

if [ -z "${PAYLOAD}" ] || [ "${PAYLOAD}" == "null" ]; then
    echo -e "${RED}❌ accountAssociation.payload is missing or empty${NC}"
    echo -e "${YELLOW}⚠️  Add FARCASTER_ACCOUNT_ASSOCIATION_PAYLOAD to Vercel${NC}"
    HAS_ERROR=1
else
    echo -e "${GREEN}✅ accountAssociation.payload: ${PAYLOAD:0:50}...${NC}"
fi

if [ -z "${SIGNATURE}" ] || [ "${SIGNATURE}" == "null" ]; then
    echo -e "${RED}❌ accountAssociation.signature is missing or empty${NC}"
    echo -e "${YELLOW}⚠️  Add FARCASTER_ACCOUNT_ASSOCIATION_SIGNATURE to Vercel${NC}"
    HAS_ERROR=1
else
    echo -e "${GREEN}✅ accountAssociation.signature: ${SIGNATURE:0:50}...${NC}"
fi

echo ""

# Check for frame config
FRAME_VERSION=$(echo "${RESPONSE}" | jq -r '.frame.version // empty')
if [ -n "${FRAME_VERSION}" ]; then
    echo -e "${GREEN}✅ Frame config present (version: ${FRAME_VERSION})${NC}"
else
    echo -e "${YELLOW}⚠️  Frame config missing${NC}"
fi

# Check for required fields
NAME=$(echo "${RESPONSE}" | jq -r '.frame.name // empty')
if [ -n "${NAME}" ]; then
    echo -e "${GREEN}✅ App name: ${NAME}${NC}"
fi

echo ""
echo "==========================================="

if [ -n "${HAS_ERROR}" ]; then
    echo -e "${RED}❌ Integration incomplete${NC}"
    echo ""
    echo "Next steps:"
    echo "1. Add missing environment variables to Vercel"
    echo "2. Redeploy your app"
    echo "3. Run this script again"
    echo ""
    echo "See: ADD_TO_VERCEL_NOW.md"
    exit 1
else
    echo -e "${GREEN}🎉 All checks passed!${NC}"
    echo ""
    echo "Your Farcaster Mini App integration is complete!"
    echo ""
    echo "Next steps:"
    echo "1. Share your app URL in Farcaster: https://${DOMAIN}"
    echo "2. Verify the preview shows correctly"
    echo "3. Click to launch and test!"
    echo ""
    echo "Full manifest:"
    echo "${RESPONSE}" | jq .
fi
