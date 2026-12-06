export default function BrandMark({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 36" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M5 33V5.5A2.5 2.5 0 0 1 7.5 3H20" />
      <path d="M11.4 23.3C9 13.6 14.9 7.4 27 7.4c-.2 9.5-5.7 17.8-15.6 15.9Z" />
      <path d="M11.4 23.3c2.2-4.6 5.2-8.1 10.3-11.7" />
    </svg>
  );
}
