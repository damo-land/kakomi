import type { Locale } from './routing';

/**
 * Display metadata per locale. Not surfaced in any UI yet (no switcher), but
 * the design keeps it ready for a future opt-in language picker.
 * `dateLocale` is the BCP-47 tag used for `Intl`/`useFormatter` date+number
 * formatting; `font` selects which Noto family the body should use.
 */
export const LOCALE_META: Record<
  Locale,
  { label: string; dateLocale: string; cjk: boolean }
> = {
  en: { label: 'English', dateLocale: 'en-GB', cjk: false },
  pl: { label: 'Polski', dateLocale: 'pl-PL', cjk: false },
  ja: { label: '日本語', dateLocale: 'ja-JP', cjk: true },
  ko: { label: '한국어', dateLocale: 'ko-KR', cjk: true },
};
