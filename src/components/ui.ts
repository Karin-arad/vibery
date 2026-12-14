/** Class recipes for DESIGN.md components, shared by server and client components. */
const button =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-pill border text-[15px] font-semibold no-underline transition-[background-color,transform] active:scale-[0.98]';

export const buttonPrimary = `${button} border-plum bg-plum px-[22px] text-sugar hover:border-plum-deep hover:bg-plum-deep hover:text-sugar`;
export const buttonSecondary = `${button} border-latte bg-sugar px-5 text-chocolate hover:bg-plum-tint hover:text-chocolate`;

const chip =
  'inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-pill border px-3.5 text-small no-underline transition-colors';
export const chipIdle = `${chip} border-latte bg-sugar text-chocolate hover:bg-plum-tint hover:text-chocolate`;
export const chipSelected = `${chip} border-chocolate bg-chocolate font-semibold text-sugar hover:text-sugar`;

export const sectionTitle = 'font-heading text-headline';
export const textLink = 'font-semibold text-[15px]';
