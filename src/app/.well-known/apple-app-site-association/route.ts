import { NextResponse } from 'next/server';

/**
 * Apple App Site Association (AASA) — declares which app may handle which paths
 * on kakomi.club, enabling iOS Universal Links. Served as a route handler (not a
 * static public/ file) so the content-type is guaranteed `application/json`
 * regardless of host. Must be reachable, un-redirected, at
 * https://kakomi.club/.well-known/apple-app-site-association (the next-intl
 * matcher in src/proxy.ts excludes `.well-known` so it isn't locale-rewritten).
 *
 * appID = <TeamID>.<bundleId>. paths scoped to /play/* so only game/invite links
 * open the app; marketing, privacy and home pages stay in the browser. OAuth is
 * unaffected (it uses the land.damo.kakomi:// custom scheme, not a Universal Link).
 */
export const dynamic = 'force-static';

export function GET() {
  return NextResponse.json({
    applinks: {
      apps: [],
      details: [
        {
          appID: '23Q8MBM5MM.land.damo.kakomi',
          paths: ['/play/*'],
        },
      ],
    },
  });
}
