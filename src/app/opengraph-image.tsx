import { ImageResponse } from 'next/og';

// Site-wide social card (1200×630). Brand: zinc background, amber accent, the
// 「囲」 glyph. Served at /opengraph-image and referenced from root metadata.
export const runtime = 'edge';
export const alt = 'Kakomi — play Wall Go online';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

// Satori (next/og) ships only a Latin default font, so the CJK 「囲」 glyph would
// render as tofu. Fetch a minimal Noto Serif JP subset for just that glyph at
// request time and register it so the brand mark renders correctly.
async function loadKakomiGlyphFont(): Promise<ArrayBuffer | null> {
  try {
    const css = await fetch(
      'https://fonts.googleapis.com/css2?family=Noto+Serif+JP:wght@600&text=' +
        encodeURIComponent('囲'),
      { headers: { 'User-Agent': 'Mozilla/5.0' } },
    ).then((r) => r.text());
    const url = css.match(/src:\s*url\(([^)]+)\)/)?.[1];
    if (!url) return null;
    return await fetch(url).then((r) => r.arrayBuffer());
  } catch {
    return null;
  }
}

export default async function OpengraphImage() {
  const glyphFont = await loadKakomiGlyphFont();

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-start',
          justifyContent: 'center',
          padding: '90px',
          backgroundColor: '#18181b',
          color: '#fafafa',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '28px' }}>
          <span
            style={{
              fontSize: 150,
              lineHeight: 1,
              color: '#c8a455',
              fontFamily: glyphFont ? 'Noto Serif JP' : 'sans-serif',
            }}
          >
            囲
          </span>
          <span style={{ fontSize: 110, fontWeight: 600 }}>Kakomi</span>
        </div>
        <span style={{ marginTop: 36, fontSize: 46, color: '#d4d4d8' }}>
          Play Wall Go online
        </span>
        <span style={{ marginTop: 14, fontSize: 30, color: '#a1a1aa' }}>
          The territory board game from The Devil&apos;s Plan
        </span>
      </div>
    ),
    {
      ...size,
      fonts: glyphFont
        ? [{ name: 'Noto Serif JP', data: glyphFont, style: 'normal', weight: 600 }]
        : [],
    },
  );
}
