// Shared privacy policy content. Rendered by the Next page (public store URL) and the
// SPA /privacy route. Plain JSX (no client hooks) so it works as a server component too.
const ENTITY = 'Kakomi';
const OPERATOR = 'Damian Kosinski';
const CONTACT = 'xyz@damo.land';
const EFFECTIVE = '28 November 2026';

export function PrivacyPolicy() {
  return (
    <div className="mx-auto max-w-measure box-content px-6 pt-6 pb-10 flex flex-col gap-6 type-body text-ink">
      <div>
        <p className="type-micro text-faded mb-2.5">Effective {EFFECTIVE}</p>
        <h1 className="type-display text-ink">
          What we keep
          <span aria-hidden className="inline-block bg-prime align-baseline" style={{ width: '0.14em', height: '0.14em', marginLeft: '0.09em' }} />
        </h1>
        <div className="h-px w-full bg-ink opacity-85 mt-3.5" />
      </div>

      <p>
        {ENTITY} is a Wall Go (Kakomi) game. This policy explains what data the app
        collects, why, and your choices. By using {ENTITY} you agree to this policy.
      </p>

      <section className="flex flex-col gap-2">
        <h2 className="type-title text-ink">What we collect</h2>
        <ul className="list-disc ml-5 space-y-1.5">
          <li><strong>Account</strong>: your email address (for sign-in) and, if you use a social login, the identifier returned by Google or Apple.</li>
          <li><strong>Profile</strong>: the username and display name you choose.</li>
          <li><strong>Gameplay</strong>: your games, moves, results, and rating, used to run matches and leaderboards.</li>
          <li><strong>Device token</strong>: if you enable notifications, a push token so we can send &ldquo;your turn&rdquo; alerts.</li>
        </ul>
        <p>The iOS app has no third-party analytics or session recording. The website uses Microsoft Clarity, an analytics and session-recording tool, to see how people use its pages. Clarity runs on the website only.</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="type-title text-ink">How we use it</h2>
        <p>
          To create your account, run online matches and matchmaking, calculate ratings
          and leaderboards, and send turn notifications you opt into. We do not sell your data.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="type-title text-ink">Service providers</h2>
        <p>
          We use Supabase (authentication, database, realtime) and Firebase Cloud Messaging /
          Apple Push Notification service to deliver notifications. On the website, Microsoft
          Clarity provides analytics and session recording. These providers process data on our
          behalf to operate the service.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="type-title text-ink">Your choices</h2>
        <ul className="list-disc ml-5 space-y-1.5">
          <li><strong>Delete your account</strong> at any time in you → Account → delete my account. This permanently removes your account, profile, and rating history.</li>
          <li><strong>Notifications</strong> can be turned off in your device settings.</li>
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="type-title text-ink">Children</h2>
        <p>{ENTITY} is not directed to children under 13, and we do not knowingly collect their data.</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="type-title text-ink">Changes</h2>
        <p>We may update this policy; material changes will be reflected by a new effective date.</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="type-title text-ink">Contact</h2>
        <p>{ENTITY} is operated by {OPERATOR}.</p>
        <p>Questions? Email <a className="text-link text-ink" href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
      </section>
    </div>
  );
}
