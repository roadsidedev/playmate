import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "./providers";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { ServiceWorkerRegistration } from "../components/ServiceWorkerRegistration";

const appUrl =
  process.env.NEXT_PUBLIC_APP_URL ?? "https://onchain-checkers.vercel.app";
const normalizedAppUrl = appUrl.endsWith("/") ? appUrl.slice(0, -1) : appUrl;
const previewImageUrl = `${normalizedAppUrl}/preview-1200x630.png`;
const farcasterImageUrl = `${normalizedAppUrl}/og/miniapp.png`;
const farcasterSplashImageUrl = `${normalizedAppUrl}/splash-200.png`;
const farcasterSplashBackgroundColor = "#0f172a";
const iconUrl = `${normalizedAppUrl}/icon-1024.png`;

export const metadata: Metadata = {
  title: "Onchain Checkers",
  description:
    "Skill-based real-money checkers on Base. Play for real money with USDC stakes.",
  metadataBase: new URL(normalizedAppUrl),
  manifest: "/manifest.json",
  openGraph: {
    title: "Onchain Checkers",
    description:
      "Skill-based real-money checkers on Base. Play for real money with USDC stakes.",
    url: normalizedAppUrl,
    siteName: "Onchain Checkers",
    images: [
      {
        url: previewImageUrl,
        width: 1200,
        height: 630,
        alt: "Onchain Checkers - Play for Real Money",
      },
    ],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Onchain Checkers",
    description:
      "Skill-based real-money checkers on Base. Play for real money with USDC stakes.",
    images: [previewImageUrl],
    creator: "@onchain_checkers",
  },
  icons: {
    icon: iconUrl,
    apple: iconUrl,
  },
  other: {
    // Farcaster Mini App embed meta tag (3:2 aspect ratio image)
    "fc:miniapp": JSON.stringify({
      version: "1",
      imageUrl: farcasterImageUrl,
      aspectRatio: "3:2",
      splashImageUrl: farcasterSplashImageUrl,
      splashBackgroundColor: farcasterSplashBackgroundColor,
      button: {
        title: "Play now",
        action: {
          type: "launch_miniapp",
          name: "Onchain Checkers",
          url: normalizedAppUrl,
        },
      },
    }),
    // Farcaster Frame embed meta tag (3:2 aspect ratio image)
    "fc:frame": JSON.stringify({
      version: "1",
      imageUrl: farcasterImageUrl,
      aspectRatio: "3:2",
      splashImageUrl: farcasterSplashImageUrl,
      splashBackgroundColor: farcasterSplashBackgroundColor,
      button: {
        title: "Play now",
        action: {
          type: "launch_frame",
          name: "Onchain Checkers",
          url: normalizedAppUrl,
        },
      },
    }),
    "og:image:width": "1200",
    "og:image:height": "630",
    "og:image:type": "image/png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <ErrorBoundary>
          <Providers>
            <ServiceWorkerRegistration />
            {children}
          </Providers>
        </ErrorBoundary>
      </body>
    </html>
  );
}
