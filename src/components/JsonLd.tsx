/**
 * Server-rendered JSON-LD. Emits a <script type="application/ld+json"> into the
 * initial HTML so crawlers and AI fetchers (which often don't run JS) can read
 * the structured data. Pass any schema.org object (or array) as `data`.
 */
export function JsonLd({ data }: { data: Record<string, unknown> | Record<string, unknown>[] }) {
  return (
    <script
      type="application/ld+json"
      // JSON.stringify output is safe to inline; no user input flows in here.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}
