import type { ReactNode } from 'react';

/** Macaron-pink touch surface for empty states and gentle prompts. */
export function EmptyPanel({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2.5 rounded-md border border-dashed border-latte bg-macaron p-5 md:p-6">
      <h2 className="font-heading text-title">{title}</h2>
      {body && <p className="max-w-[60ch] text-small text-cocoa">{body}</p>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
