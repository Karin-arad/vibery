import type { CSSProperties } from 'react';

/** App icon as a 22%-rounded square (iOS-like), with a letter tile when there is no icon. */
export function AppIcon({
  src,
  name,
  size,
  className = '',
  style: extra,
}: {
  src: string | null;
  name: string;
  size: number;
  className?: string;
  style?: CSSProperties;
}) {
  const style = { width: size, height: size, borderRadius: Math.round(size * 0.22), ...extra };
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element -- builder media from Supabase storage
    return <img src={src} alt="" width={size} height={size} style={style} className={`flex-none border border-latte bg-sugar object-cover ${className}`} />;
  }
  return (
    <span
      aria-hidden="true"
      style={{ ...style, fontSize: Math.round(size * 0.46) }}
      className={`flex flex-none items-center justify-center bg-plum-tint font-heading font-extrabold text-chocolate ${className}`}
    >
      {[...name.trim()][0]?.toUpperCase()}
    </span>
  );
}
