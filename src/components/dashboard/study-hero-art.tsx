interface StudyHeroArtProps {
  label: string;
}

export function StudyHeroArt({ label }: StudyHeroArtProps) {
  return (
    <div className="relative h-44 w-full overflow-hidden rounded-2xl border border-border/70 bg-[#2a211b] sm:h-48 sm:w-44 shrink-0">
      <svg
        viewBox="0 0 220 240"
        className="h-full w-full"
        role="img"
        aria-label="Cozy evening study desk illustration"
      >
        <defs>
          <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1b2638" />
            <stop offset="100%" stopColor="#35465c" />
          </linearGradient>
          <radialGradient id="lampGlow" cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor="#f5c678" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#d18b47" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Room wall */}
        <rect width="220" height="240" fill="#463326" />
        {/* Window */}
        <rect x="20" y="18" width="102" height="106" rx="6" fill="url(#skyGrad)" stroke="#2c1f16" strokeWidth="4" />
        <line x1="71" y1="18" x2="71" y2="124" stroke="#2c1f16" strokeWidth="3" />
        <line x1="20" y1="70" x2="122" y2="70" stroke="#2c1f16" strokeWidth="3" />
        {/* Moon & stars */}
        <circle cx="96" cy="40" r="8" fill="#f7e3b5" />
        <circle cx="38" cy="36" r="1.5" fill="#fff6dc" />
        <circle cx="52" cy="52" r="1.2" fill="#fff6dc" />
        <circle cx="88" cy="96" r="1.3" fill="#fff6dc" />
        {/* Lamp glow */}
        <circle cx="152" cy="126" r="76" fill="url(#lampGlow)" />
        {/* Bookshelf right */}
        <rect x="136" y="22" width="70" height="80" rx="4" fill="#32231a" />
        <rect x="142" y="34" width="12" height="28" rx="2" fill="#b78a5b" />
        <rect x="156" y="38" width="10" height="24" rx="2" fill="#6f7d5b" />
        <rect x="168" y="30" width="14" height="32" rx="2" fill="#9c5a44" />
        <rect x="184" y="39" width="14" height="23" rx="2" fill="#d9be94" />
        <line x1="140" y1="64" x2="202" y2="64" stroke="#5b4131" strokeWidth="3" />
        {/* Desk */}
        <rect x="0" y="166" width="220" height="74" fill="#654632" />
        <rect x="0" y="166" width="220" height="6" fill="#7d583f" />
        {/* Laptop */}
        <polygon points="34,166 104,166 96,118 28,118" fill="#2c2925" />
        <polygon points="38,162 98,162 92,123 32,123" fill="#f2dec0" />
        <rect x="30" y="165" width="84" height="7" rx="2" fill="#46403a" />
        {/* Desk Lamp */}
        <path d="M168 166 L168 118 L148 112" stroke="#24201c" strokeWidth="4" fill="none" strokeLinecap="round" />
        <polygon points="136,116 158,116 150,102 142,102" fill="#d99a4e" />
        {/* Coffee mug */}
        <rect x="176" y="150" width="18" height="16" rx="3" fill="#f3ebd9" />
        <path d="M194 154 C200 154 200 162 194 162" stroke="#f3ebd9" strokeWidth="2.5" fill="none" />
        {/* Notebook */}
        <rect x="116" y="169" width="54" height="14" rx="2" fill="#efe7d6" />
        {/* Student silhouette */}
        <circle cx="118" cy="112" r="20" fill="#2a1d17" />
        <path d="M84 188 C86 144 104 134 122 134 C140 134 152 148 152 188 Z" fill="#8b6246" />
      </svg>

      <span className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-xs">
        <span className="size-1.5 rounded-full bg-emerald-400" />
        {label}
      </span>
    </div>
  );
}
