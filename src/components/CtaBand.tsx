import { buttonLemon } from './ui';

/** The end-of-page band, the same on every page: chocolate, rounded, a lemon "Bake an app" pill. */
export function CtaBand({ title, body, href, label }: { title: string; body: string; href: string; label: string }) {
  return (
    <section className="flex flex-col items-start justify-between gap-8 rounded-lg bg-chocolate p-8 text-sugar md:flex-row md:items-center md:p-12">
      <div className="flex max-w-[640px] flex-col gap-2.5">
        <h2 className="font-heading text-[clamp(2rem,4vw,2.75rem)] font-extrabold leading-none tracking-[-0.02em]">{title}</h2>
        <p className="text-[18px] leading-normal">{body}</p>
      </div>
      <a href={href} className={buttonLemon}>
        {label}
      </a>
    </section>
  );
}
