import { NavShell } from '@/components/NavShell';
import { PrivacyPolicy } from '@/components/PrivacyPolicy';

export function Privacy() {
  return (
    <NavShell back="/">
      <PrivacyPolicy />
    </NavShell>
  );
}
