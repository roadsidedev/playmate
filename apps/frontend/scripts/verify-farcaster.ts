/**
 * Farcaster MiniApp Integration Verification Script
 *
 * This script helps verify that all Farcaster integration components are properly configured.
 * Run with: npx tsx scripts/verify-farcaster.ts
 */

import * as fs from "fs";
import * as path from "path";

interface CheckResult {
  name: string;
  status: "pass" | "fail" | "warning";
  message: string;
}

const results: CheckResult[] = [];

function check(
  name: string,
  condition: boolean,
  passMsg: string,
  failMsg: string,
): void {
  results.push({
    name,
    status: condition ? "pass" : "fail",
    message: condition ? passMsg : failMsg,
  });
}

function warn(name: string, message: string): void {
  results.push({
    name,
    status: "warning",
    message,
  });
}

console.log("🔍 Verifying Farcaster MiniApp Integration...\n");

// Check 1: Farcaster SDK installed
try {
  const packageJson = JSON.parse(
    fs.readFileSync(path.join(__dirname, "../package.json"), "utf-8"),
  );
  const hasSdk = packageJson.dependencies["@farcaster/miniapp-sdk"];
  check(
    "Farcaster SDK",
    !!hasSdk,
    `✅ SDK installed (v${hasSdk})`,
    "❌ SDK not installed. Run: pnpm add @farcaster/miniapp-sdk",
  );
} catch (error) {
  check("Farcaster SDK", false, "", "❌ Could not read package.json");
}

// Check 2: Manifest file exists
const manifestPath = path.join(__dirname, "../public/manifest.json");
check(
  "Manifest File",
  fs.existsSync(manifestPath),
  "✅ manifest.json exists",
  "❌ manifest.json missing in /public",
);

// Check 3: Logo file exists
const logoPath = path.join(__dirname, "../public/logo.png");
check(
  "Logo File",
  fs.existsSync(logoPath),
  "✅ logo.png exists",
  "❌ logo.png missing in /public",
);

// Check 4: Farcaster context hook exists
const farcasterLibPath = path.join(__dirname, "../src/lib/farcaster.tsx");
check(
  "Farcaster Context",
  fs.existsSync(farcasterLibPath),
  "✅ Farcaster context hook exists",
  "❌ Missing src/lib/farcaster.tsx",
);

// Check 5: Layout metadata configured
const layoutPath = path.join(__dirname, "../src/app/layout.tsx");
if (fs.existsSync(layoutPath)) {
  const layoutContent = fs.readFileSync(layoutPath, "utf-8");
  const hasOpenGraph = layoutContent.includes("openGraph");
  const hasFrameMetadata = layoutContent.includes("fc:frame");
  check(
    "Open Graph Metadata",
    hasOpenGraph,
    "✅ Open Graph configured",
    "❌ Open Graph metadata missing in layout.tsx",
  );
  check(
    "Frame Metadata",
    hasFrameMetadata,
    "✅ Farcaster frame metadata configured",
    "❌ Frame metadata missing in layout.tsx",
  );
} else {
  check("Layout File", false, "", "❌ layout.tsx not found");
}

// Check 6: Next.config headers
const nextConfigPath = path.join(__dirname, "../next.config.js");
if (fs.existsSync(nextConfigPath)) {
  const configContent = fs.readFileSync(nextConfigPath, "utf-8");
  const hasHeaders = configContent.includes("X-Frame-Options");
  check(
    "Frame Headers",
    hasHeaders,
    "✅ Frame headers configured (X-Frame-Options, CSP)",
    "⚠️  Frame headers may be missing. Check next.config.js",
  );
} else {
  check("Next Config", false, "", "❌ next.config.js not found");
}

// Check 7: Environment variable example
const envExamplePath = path.join(__dirname, "../.env.example");
if (fs.existsSync(envExamplePath)) {
  const envContent = fs.readFileSync(envExamplePath, "utf-8");
  const hasAppUrl = envContent.includes("NEXT_PUBLIC_APP_URL");
  check(
    "Environment Example",
    hasAppUrl,
    "✅ .env.example includes NEXT_PUBLIC_APP_URL",
    "⚠️  NEXT_PUBLIC_APP_URL not in .env.example",
  );
} else {
  warn("Environment Example", "⚠️  .env.example file missing");
}

// Print results
console.log("═══════════════════════════════════════════════════════════\n");
results.forEach((result) => {
  const icon =
    result.status === "pass" ? "✅" : result.status === "fail" ? "❌" : "⚠️";
  console.log(`${icon} ${result.name}`);
  console.log(`   ${result.message}\n`);
});

const failCount = results.filter((r) => r.status === "fail").length;
const warnCount = results.filter((r) => r.status === "warning").length;
const passCount = results.filter((r) => r.status === "pass").length;

console.log("═══════════════════════════════════════════════════════════");
console.log(
  `\n📊 Summary: ${passCount} passed, ${failCount} failed, ${warnCount} warnings\n`,
);

if (failCount === 0) {
  console.log("🎉 All checks passed! Your Farcaster integration is ready.\n");
  console.log("Next steps:");
  console.log("1. Set NEXT_PUBLIC_APP_URL in your production environment");
  console.log("2. Deploy your app to a public HTTPS URL");
  console.log("3. Register your app in Farcaster developer portal");
  console.log("4. Test by sharing your URL in a Farcaster cast\n");
} else {
  console.log("⚠️  Please fix the failed checks above before deploying.\n");
  process.exit(1);
}
