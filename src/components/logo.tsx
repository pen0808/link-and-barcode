export function BrandMark({ size = 36, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="16" fill="#111111" />
      <path
        d="M16 1h32c8.284 0 15 6.716 15 15v2c0-8.284-6.716-15-15-15H16C7.716 3 1 9.716 1 18v-2C1 7.716 7.716 1 16 1Z"
        fill="#FFFFFF"
        fillOpacity=".09"
      />
      <path d="M15 16 20 11h4v42h-4.5A4.5 4.5 0 0 1 15 48.5V16Z" fill="#FFFFFF" />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M20 22h17a12 12 0 0 1 0 24H20V22Zm4 8v8h13a4 4 0 0 0 0-8H24Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

export default function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-3 ${className}`}>
      <BrandMark size={36} />
      <span>pencoder</span>
    </span>
  );
}
