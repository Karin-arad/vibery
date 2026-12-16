/** Class recipes for DESIGN.md components, shared by server and client components. */
const button =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-pill border text-[15px] font-semibold no-underline transition-[background-color,transform,box-shadow] duration-200 active:scale-[0.98]';

/** The site's lift (as on cards): up 2px with the Lift shadow, and any icon nudged towards the reading end. */
export const lift =
  'hover:shadow-lift focus-visible:shadow-lift motion-safe:hover:-translate-y-0.5 [&_svg]:transition-transform [&_svg]:duration-200 motion-safe:hover:[&_svg]:translate-x-0.5 motion-safe:rtl:hover:[&_svg]:-translate-x-0.5';

export const buttonPrimary = `${button} ${lift} border-plum bg-plum px-[22px] text-sugar hover:border-plum-deep hover:bg-plum-deep hover:text-sugar`;
export const buttonSecondary = `${button} ${lift} border-latte bg-sugar px-5 text-chocolate hover:bg-plum-tint hover:text-chocolate`;
/** The lemon call to action on chocolate bands (home and browse end bands). */
export const buttonLemon = `${button} ${lift} min-h-13 flex-none whitespace-nowrap border-lemon bg-lemon px-7 text-[17px] font-bold text-chocolate hover:border-lemon-deep hover:bg-lemon-deep hover:text-chocolate`;

const chip =
  'inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-pill border px-3.5 text-small no-underline transition-colors';
export const chipIdle = `${chip} border-latte bg-sugar text-chocolate hover:bg-plum-tint hover:text-chocolate`;
export const chipSelected = `${chip} border-chocolate bg-chocolate font-semibold text-sugar hover:border-cocoa hover:bg-cocoa hover:text-sugar`;

export const sectionTitle = 'font-heading text-headline';
/** A text link whose underline grows from the reading edge on hover (globals.css .link-grow). */
export const growLink = 'link-grow no-underline';
export const textLink = `${growLink} font-semibold text-[15px]`;
