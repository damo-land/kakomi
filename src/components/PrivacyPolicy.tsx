// Shared privacy policy content. Rendered by the Next page (public store URL) and the
// SPA /privacy route. Plain JSX (no client hooks) so it works as a server component too.
// TODO before submission: confirm the legal entity name and support email below.

const ENTITY = 'Kakomi';
const CONTACT = 'support@kakomi.club';
const EFFECTIVE = '14 June 2026';

export function PrivacyPolicy() {
  return (
    <div className="max-w-2xl mx-auto px-6 py-10 flex flex-col gap-6 text-ink-2 text-[15px] leading-[24px]">
      <div>
        <h1 className="text-2xl font-serif font-medium text-ink-1">Privacy policy</h1>
        <p className="text-[13px] text-ink-3 mt-1">Effective {EFFECTIVE}</p>
      </div>

      <p>
        {ENTITY} is a Wall Go (Kakomi) game. This policy explains what data the app
        collects, why, and your choices. By using {ENTITY} you agree to this policy.
      </p>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-medium text-ink-1">What we collect</h2>
        <ul className="list-disc ml-5 space-y-1.5">
          <li><strong>Account</strong> — your email address (for sign-in) and, if you use a social login, the identifier returned by Google or Apple.</li>
          <li><strong>Profile</strong> — the username and display name you choose.</li>
          <li><strong>Gameplay</strong> — your games, moves, results, and rating, used to run matches and leaderboards.</li>
          <li><strong>Device token</strong> — if you enable notifications, a push token so we can send &ldquo;your turn&rdquo; alerts.</li>
        </ul>
        <p>The app does not include third-party analytics or session-recording.</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-medium text-ink-1">How we use it</h2>
        <p>
          To create your account, run online matches and matchmaking, calculate ratings
          and leaderboards, and send turn notifications you opt into. We do not sell your data.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-medium text-ink-1">Service providers</h2>
        <p>
          We use Supabase (authentication, database, realtime) and Firebase Cloud Messaging /
          Apple Push Notification service to deliver notifications. These providers process data
          on our behalf to operate the app.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-medium text-ink-1">Your choices</h2>
        <ul className="list-disc ml-5 space-y-1.5">
          <li><strong>Delete your account</strong> at any time in Profile → Danger zone. This permanently removes your account, profile, and rating history.</li>
          <li><strong>Notifications</strong> can be turned off in your device settings.</li>
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-medium text-ink-1">Children</h2>
        <p>{ENTITY} is not directed to children under 13, and we do not knowingly collect their data.</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-medium text-ink-1">Changes</h2>
        <p>We may update this policy; material changes will be reflected by a new effective date.</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-medium text-ink-1">Contact</h2>
        <p>Questions? Email <a className="text-accent hover:text-accent-dim" href={`mailto:${CONTACT}`}>{CONTACT}</a>.</p>
      </section>
    </div>
  );
}
