import { ImageResponse } from 'next/og';

// Site-wide social card (1200×630). Series identity (A10): ink surface,
// lowercase wordmark in Funnel Display, blue square stop on the baseline.
export const runtime = 'edge';
export const alt = 'kakomi · play wall go online';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function OpengraphImage() {
  // Static-weight Funnel Display subset, bundled next to this file. If the
  // fetch fails at the edge, render with Satori's default face rather than
  // 500-ing the whole social card.
  let funnel: ArrayBuffer | null = null;
  try {
    funnel = await fetch(new URL('./FunnelDisplayOG.ttf', import.meta.url)).then(
      (r) => r.arrayBuffer(),
    );
  } catch {
    funnel = null;
  }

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
          padding: '96px',
          backgroundColor: '#131311',
          color: '#F2F1EC',
          fontFamily: 'Funnel Display',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-end' }}>
          <span style={{ fontSize: 160, lineHeight: 1, letterSpacing: '-0.02em' }}>
            kakomi
          </span>
          <span
            style={{
              width: 24,
              height: 24,
              backgroundColor: '#2337FF',
              marginLeft: 14,
              marginBottom: 14,
            }}
          />
        </div>
        <span style={{ marginTop: 42, fontSize: 44, color: '#8E8D85' }}>
          wall go, online.
        </span>
        <span style={{ marginTop: 16, fontSize: 30, color: '#8E8D85' }}>
          The territory game from The Devil&apos;s Plan.
        </span>
      </div>
    ),
    {
      ...size,
      fonts: funnel
        ? [{ name: 'Funnel Display', data: funnel, style: 'normal', weight: 600 }]
        : [],
    },
  );
}
