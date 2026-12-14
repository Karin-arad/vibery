/**
 * Static stand-in for the Phase 3 oven hero: an open oven door with plum, pink and lemon flames,
 * drawn in DESIGN.md colours. Decorative only.
 */
export function OvenArt({ className = '' }: { className?: string }) {
  const flames = [
    { start: '14%', w: '16%', h: '30%', c: 'bg-plum' },
    { start: '28%', w: '20%', h: '48%', c: 'bg-macaron' },
    { start: '43%', w: '17%', h: '38%', c: 'bg-lemon' },
    { start: '56%', w: '19%', h: '54%', c: 'bg-macaron' },
    { start: '71%', w: '14%', h: '27%', c: 'bg-plum' },
  ];
  return (
    <div aria-hidden="true" className={`relative overflow-hidden rounded-[28px] bg-chocolate ${className}`}>
      <div className="absolute inset-x-[6%] top-[5%] flex items-center justify-between">
        <div className="flex gap-[clamp(8px,2vw,14px)]">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="block size-[clamp(14px,4.6vw,22px)] rounded-full bg-macaron" />
          ))}
        </div>
        <span className="block h-[clamp(8px,2vw,10px)] w-[22%] rounded-pill bg-latte/70" />
      </div>
      <div className="absolute inset-x-[10%] top-[16%] bottom-[9%] overflow-hidden rounded-[22px] border-[3px] border-macaron bg-chocolate">
        <div className="absolute inset-0 bg-[radial-gradient(60%_70%_at_50%_88%,var(--color-lemon)_0%,var(--color-macaron)_34%,var(--color-plum)_68%,var(--color-chocolate)_100%)]" />
        {flames.map((f, i) => (
          <span
            key={i}
            className={`absolute bottom-0 block rounded-[50%_50%_45%_45%/70%_70%_30%_30%] opacity-90 ${f.c}`}
            style={{ insetInlineStart: f.start, width: f.w, height: f.h }}
          />
        ))}
        <span className="absolute inset-x-[12%] top-[10%] block h-[3px] rounded-pill bg-sugar/25" />
      </div>
    </div>
  );
}
