import Link from 'next/link';
export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <rect width="32" height="32" rx="9" fill="url(#lg)" />
      <rect x="7" y="7" width="8" height="8" rx="2.2" fill="#fff" />
      <rect x="17" y="7" width="8" height="8" rx="2.2" fill="#fff" fillOpacity=".45" />
      <rect x="7" y="17" width="8" height="8" rx="2.2" fill="#fff" fillOpacity=".45" />
      <rect x="17" y="17" width="8" height="8" rx="2.2" fill="#3ee6b0" />
      <defs><linearGradient id="lg" x1="0" y1="0" x2="32" y2="32"><stop stopColor="#8f82ff" /><stop offset="1" stopColor="#4b3fd6" /></linearGradient></defs>
    </svg>
  );
}
export function Logo({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2.5 font-semibold tracking-tight">
      <LogoMark /> <span className="text-[17px]">Quorum</span>
    </Link>
  );
}
