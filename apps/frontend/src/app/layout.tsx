import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Space_Grotesk, Space_Mono } from "next/font/google";
import { Providers } from "./providers";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { ServiceWorkerRegistration } from "../components/ServiceWorkerRegistration";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
  weight: ["300", "400", "500", "600", "700"],
});

const spaceMono = Space_Mono({
  subsets: ["latin"],
  variable: "--font-space-mono",
  display: "swap",
  weight: ["400", "700"],
});

const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://playmate-dev.vercel.app";
const normalizedAppUrl = appUrl.endsWith("/") ? appUrl.slice(0, -1) : appUrl;
const previewImageUrl = `${normalizedAppUrl}/preview-1200x630.png`;
const farcasterImageUrl = `${normalizedAppUrl}/og/miniapp.png`;
const farcasterSplashImageUrl = `${normalizedAppUrl}/splash-200.png`;
const farcasterSplashBackgroundColor = "#0f172a";
const iconUrl = `${normalizedAppUrl}/icon-1024.png`;

export const metadata: Metadata = {
  title: "Playmate",
  description: "Skill-based real-money checkers on Base. Play for real money with USDC stakes.",
  metadataBase: new URL(normalizedAppUrl),
  manifest: "/manifest.json",
  openGraph: {
    title: "Playmate",
    description: "Skill-based real-money checkers on Base. Play for real money with USDC stakes.",
    url: normalizedAppUrl,
    siteName: "Playmate",
    images: [
      {
        url: previewImageUrl,
        width: 1200,
        height: 630,
        alt: "Playmate - Play for Real Money",
      },
    ],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Playmate",
    description: "Skill-based real-money checkers on Base. Play for real money with USDC stakes.",
    images: [previewImageUrl],
    creator: "@playmate",
  },
  icons: {
    icon: iconUrl,
    apple: iconUrl,
  },
  other: {
    "base:app_id": "693b8ccee6be54f5ed71d70c",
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
          name: "Playmate",
          url: normalizedAppUrl
        }
      }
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
          name: "Playmate",
          url: normalizedAppUrl
        }
      }
    }),
    "og:image:width": "1200",
    "og:image:height": "630",
    "og:image:type": "image/png",
    "talentapp:project_verification": "5a87b95bb36f233bb0897a74fc83f6689608162eacb32b37d63be670189fcf8113c276022908bb8ca20b5b6c1308cb7a5772be67f2af1242c34fd86ad9673515",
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
    <html lang="en" className={`${spaceGrotesk.variable} ${spaceMono.variable}`}>
      <body className="font-sans antialiased">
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