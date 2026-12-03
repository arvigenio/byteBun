// The Byte Bun logo: a flat version of Bunnessa (the sesame bun with a headset) and the wordmark.
// To use an image instead, pass `src` (e.g. <Logo src="/logo.svg" />). The wordmark is inside the
// SVG so it scales with the mark. The same bun is in public/favicon.svg and BouncingBun.jsx.

/** The mark on its own: a sesame bun wearing a headset, with a sparkle. */
export function LogoMark({ className = 'size-7' }) {
  return (
    <svg viewBox="-2 0 104 94" className={className} role="img" aria-label="Byte Bun">
      <BunShape />
    </svg>
  );
}

/** Drawn on a 100-unit grid: the bun spans x 8–92, y 20–92; the headset reaches x 1–99. */
function BunShape() {
  return (
    <>
      {/* Sparkle: getting noticed */}
      <path d="M88 2l2 7 7 2-7 2-2 7-2-7-7-2 7-2Z" fill="#FFA612" />
      {/* The bun: a dome on a darker base */}
      <path d="M8 74C8 38 28 20 50 20s42 18 42 54c0 12-12 18-42 18S8 86 8 74Z" fill="#E89A45" />
      <path d="M10 76c4 12 20 16 40 16s36-4 40-16c-6 6-22 9-40 9s-34-3-40-9Z" fill="#B5651F" />
      {/* Sesame seeds */}
      <g fill="#FFF6E5">
        <ellipse cx="40" cy="31" rx="4" ry="2" transform="rotate(-20 40 31)" />
        <ellipse cx="57" cy="30" rx="4" ry="2" transform="rotate(20 57 30)" />
        <ellipse cx="29" cy="44" rx="4" ry="2" transform="rotate(-50 29 44)" />
        <ellipse cx="68" cy="40" rx="4" ry="2" transform="rotate(45 68 40)" />
      </g>
      {/* Headset: the tech, always-on assistant */}
      <path d="M7 60C4 6 96 6 93 60" fill="none" stroke="#331165" strokeWidth="6" strokeLinecap="round" />
      <rect x="0" y="51" width="14" height="22" rx="6" fill="#331165" />
      <rect x="86" y="51" width="14" height="22" rx="6" fill="#331165" />
      <rect x="4" y="56" width="5" height="12" rx="2.5" fill="#14B8A6" />
      <rect x="91" y="56" width="5" height="12" rx="2.5" fill="#14B8A6" />
      <path d="M9 72q4 12 21 10" fill="none" stroke="#331165" strokeWidth="4.5" strokeLinecap="round" />
      <circle cx="32" cy="81.5" r="5.5" fill="#14B8A6" />
      {/* Face */}
      <ellipse cx="39" cy="61" rx="4.5" ry="5.2" fill="#3B2314" />
      <ellipse cx="61" cy="61" rx="4.5" ry="5.2" fill="#3B2314" />
      <path d="M43.5 69q6.5 6.5 13 0" fill="none" stroke="#3B2314" strokeWidth="3.6" strokeLinecap="round" />
    </>
  );
}

export function Logo({ src, className = 'h-7 w-auto' }) {
  if (src) return <img src={src} alt="Byte Bun" className={className} />;
  return (
    <svg viewBox="0 0 132 28" className={className} role="img" aria-label="Byte Bun">
      <g transform="translate(0.6 0.6) scale(0.28)">
        <BunShape />
      </g>
      <text x="40" y="20" fontSize="16" fontWeight="800" letterSpacing="0.6" className="fill-byte-purple">
        BYTE <tspan className="fill-gold-dark">BUN</tspan>
      </text>
    </svg>
  );
}
