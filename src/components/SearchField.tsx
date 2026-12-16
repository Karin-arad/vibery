import { Icon } from './Icon';

/** GET search form to the browse page. `keep` carries the active filters as hidden fields. */
export function SearchField({
  action,
  label,
  placeholder,
  defaultValue,
  keep = {},
  size = 'md',
  className = '',
}: {
  action: string;
  label: string;
  placeholder: string;
  defaultValue?: string;
  keep?: Record<string, string | undefined>;
  size?: 'md' | 'lg';
  className?: string;
}) {
  const lg = size === 'lg';
  return (
    <form action={action} role="search" className={className}>
      {Object.entries(keep).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <label
        className={`flex items-center rounded-pill bg-sugar text-cocoa focus-within:border-plum focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-plum focus-within:outline-solid ${
          lg ? 'min-h-15 gap-3 border-2 border-plum px-[22px]' : 'min-h-11 gap-2.5 border border-latte px-4'
        }`}
      >
        <Icon name="search" size={lg ? 22 : 18} className={lg ? 'text-plum' : ''} />
        <span className="sr-only">{label}</span>
        <input
          type="search"
          name="q"
          defaultValue={defaultValue}
          placeholder={placeholder}
          maxLength={100}
          className={`min-w-0 flex-1 bg-transparent text-chocolate outline-none placeholder:text-cocoa ${lg ? 'text-[16px] md:text-[18px]' : 'text-[16px]'}`}
        />
      </label>
    </form>
  );
}
