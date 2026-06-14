import type { Metadata } from 'next';
import { PrivacyPolicy } from '@/components/PrivacyPolicy';

export const metadata: Metadata = {
  title: 'Privacy policy · Kakomi',
  description: 'How Kakomi handles your data.',
};

export default function PrivacyPage() {
  return (
    <div className="min-h-dvh bg-surface-base">
      <PrivacyPolicy />
    </div>
  );
}
