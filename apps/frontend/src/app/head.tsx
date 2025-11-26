const appUrl =
  process.env.NEXT_PUBLIC_APP_URL ?? "https://onchain-checkers.vercel.app";
const normalizedAppUrl = appUrl.endsWith("/") ? appUrl.slice(0, -1) : appUrl;
const previewImageUrl = `${normalizedAppUrl}/preview-1200x630.png`;
const iconUrl = `${normalizedAppUrl}/icon-512.png`;

export default function Head() {
  const title = "Onchain Checkers";
  const description =
    "Skill-based real-money checkers on Base. Play for real money with USDC stakes.";

  return (
    <>
      <title>{title}</title>
      <meta name="description" content={description} />
      <link rel="canonical" href={normalizedAppUrl} />
      <link rel="icon" href={iconUrl} />
      <link rel="apple-touch-icon" href={iconUrl} />
      <link rel="manifest" href="/manifest.json" />

      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:url" content={normalizedAppUrl} />
      <meta property="og:site_name" content="Onchain Checkers" />
      <meta property="og:type" content="website" />
      <meta property="og:image" content={previewImageUrl} />
      <meta property="og:image:secure_url" content={previewImageUrl} />
      <meta property="og:image:type" content="image/png" />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />

      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={previewImageUrl} />
      <meta name="twitter:url" content={normalizedAppUrl} />
      <meta name="twitter:site" content="@onchain_checkers" />
      <meta name="twitter:creator" content="@onchain_checkers" />
    </>
  );
}
