# Creating Embed Image for Farcaster

Since we need a 3:2 aspect ratio image (1200x800px recommended) for Farcaster embeds, you have a few options:

## Option 1: Use ImageMagick (if available)

```bash
cd apps/frontend/public
convert logo.png -resize 1200x800 -gravity center -extent 1200x800 -background "#6B4226" embed-image.png
```

## Option 2: Use an online tool

1. Upload logo.png to https://www.canva.com or https://www.photopea.com
2. Create a new design: 1200x800px
3. Add the logo centered on a brown checkerboard background (#6B4226)
4. Export as PNG
5. Save as `apps/frontend/public/embed-image.png`

## Option 3: Use the existing logo as-is (temporary)

For now, we'll copy the existing logo to embed-image.png:

```bash
cd apps/frontend/public
cp logo.png embed-image.png
```

This is not ideal (wrong aspect ratio) but will work temporarily until you create a proper embed image.

## Recommended: Create a custom embed image with:

- Dimensions: 1200x800px (3:2 aspect ratio)
- Background: Checkerboard pattern in brown tones
- Logo: Centered game controller icon
- Text: "Onchain Checkers" and "Real Money Checkers on Base"
- Style: Match the game's aesthetic
