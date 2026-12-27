import Link from "next/link";

/** Pastilles qui changent le paramètre « voir » de la page. */
export function Filters({ label, path, views, current }: { label: string; path: string; views: readonly (readonly [string, string])[]; current: string }) {
  return (
    <nav aria-label={label} className="mt-3 flex flex-wrap gap-2">
      {views.map(([key, name]) => (
        <Link key={key} scroll={false} href={key ? `${path}?voir=${key}` : path} aria-current={current === key ? "true" : undefined}
          className="inline-flex min-h-11 items-center rounded-full border border-line px-4 text-soft hover:text-ink aria-[current=true]:border-ink aria-[current=true]:bg-ink aria-[current=true]:font-bold aria-[current=true]:text-paper">{name}</Link>
      ))}
    </nav>
  );
}
