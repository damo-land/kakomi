// The rules screen is identical to the web version, so reuse the shared
// component (resolved via the `@` → ../src alias). The Next route adds SEO
// metadata + JSON-LD around this same body.
export { RulesClient as Rules } from '@/components/RulesClient';
