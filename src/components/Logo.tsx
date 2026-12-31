import { LOGO_PATHS, LOGO_VIEWBOX } from './logo-paths';

export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox={LOGO_VIEWBOX} className={className} role="img" aria-label="Caffido" xmlns="http://www.w3.org/2000/svg">
      {LOGO_PATHS.map((d, i) => <path key={i} d={d} fill="currentColor" fillRule="evenodd" />)}
    </svg>
  );
}
