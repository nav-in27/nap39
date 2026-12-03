import type { SVGProps } from "react";

/**
 * Vintage perforated postage stamp with mountain engraving and wavy postal cancellation lines.
 */
export function VintagePostageStamp({
  className,
  ...props
}: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 132 54"
      fill="none"
      aria-hidden="true"
      className={className}
      {...props}
    >
      {/* Wavy postal cancellation lines flowing left from the stamp */}
      <g
        stroke="#2c2117"
        strokeWidth="1.05"
        strokeLinecap="round"
        opacity="0.58"
      >
        <path d="M2 16 C12 12, 20 20, 30 16 C40 12, 48 20, 58 16 C65 13, 71 16, 76 17" />
        <path d="M4 22 C14 18, 22 26, 32 22 C42 18, 50 26, 60 22 C67 19, 72 22, 76 23" />
        <path d="M2 28 C12 24, 20 32, 30 28 C40 24, 48 32, 58 28 C65 25, 71 28, 76 29" />
        <path d="M4 34 C14 30, 22 38, 32 34 C42 30, 50 38, 60 34 C67 31, 72 34, 76 35" />
      </g>

      {/* Stamp paper & perforated edge */}
      <g transform="translate(74, 4)">
        <rect
          x="1"
          y="1"
          width="52"
          height="42"
          rx="1.5"
          fill="#cbb084"
          fillOpacity="0.65"
          stroke="#463423"
          strokeWidth="1.4"
          strokeDasharray="2.2 2.4"
        />
        <rect
          x="5"
          y="5"
          width="44"
          height="34"
          fill="#d9c096"
          fillOpacity="0.55"
          stroke="#3b2b1d"
          strokeWidth="0.9"
        />

        {/* Miniature engraved landscape */}
        <path
          d="M6 27 Q16 24 26 26 T48 25 L48 38 L6 38 Z"
          fill="#5c4733"
          fillOpacity="0.22"
        />
        <path
          d="M6 28 L16 16 L24 23 L33 13 L43 24 L48 20 L48 38 L6 38 Z"
          fill="#3f2f20"
          fillOpacity="0.35"
          stroke="#2d2116"
          strokeWidth="0.85"
          strokeLinejoin="round"
        />
        {/* Ridge shading */}
        <path
          d="M16 16 L18 26 M33 13 L35 28 M33 13 L38 25"
          stroke="#2d2116"
          strokeWidth="0.65"
          opacity="0.7"
        />
        {/* Foreground trees */}
        <path
          d="M11 37 L13 30 L15 37 M16 37 L18 31 L20 37 M38 37 L40 29 L42 37"
          stroke="#2b2015"
          strokeWidth="0.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Faint horizon sky lines */}
        <path
          d="M10 11 H24 M34 9 H44"
          stroke="#3b2b1d"
          strokeWidth="0.6"
          opacity="0.45"
        />
      </g>
    </svg>
  );
}

/**
 * Hand-engraved 8-point compass rose centered between hairline rules.
 */
export function CompassRoseDivider({
  className,
}: {
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`flex items-center gap-3 ${className ?? ""}`}
    >
      <span className="h-px flex-1 bg-[#3e2d1e]/45" />
      <svg viewBox="0 0 32 32" className="size-6 shrink-0 text-[#261c13]" fill="none">
        <circle
          cx="16"
          cy="16"
          r="5.5"
          stroke="currentColor"
          strokeWidth="0.85"
          strokeOpacity="0.6"
        />
        {/* Diagonal minor points */}
        <path
          d="M16 16 L10.5 10.5 L14.8 14.3 Z M16 16 L21.5 10.5 L17.7 14.8 Z M16 16 L21.5 21.5 L17.2 17.7 Z M16 16 L10.5 21.5 L14.3 17.2 Z"
          fill="currentColor"
          fillOpacity="0.65"
        />
        {/* Primary cardinal star (North, South, East, West) */}
        <path
          d="M16 3 L18.2 13.8 L16 16 Z"
          fill="currentColor"
        />
        <path
          d="M16 3 L13.8 13.8 L16 16 Z"
          stroke="currentColor"
          strokeWidth="0.9"
          fill="#e3cba1"
        />
        <path
          d="M16 29 L13.8 18.2 L16 16 Z"
          fill="currentColor"
        />
        <path
          d="M16 29 L18.2 18.2 L16 16 Z"
          stroke="currentColor"
          strokeWidth="0.9"
          fill="#e3cba1"
        />
        <path
          d="M29 16 L18.2 18.2 L16 16 Z"
          fill="currentColor"
        />
        <path
          d="M29 16 L18.2 13.8 L16 16 Z"
          stroke="currentColor"
          strokeWidth="0.9"
          fill="#e3cba1"
        />
        <path
          d="M3 16 L13.8 13.8 L16 16 Z"
          fill="currentColor"
        />
        <path
          d="M3 16 L13.8 18.2 L16 16 Z"
          stroke="currentColor"
          strokeWidth="0.9"
          fill="#e3cba1"
        />
        <circle cx="16" cy="16" r="1.4" fill="currentColor" />
      </svg>
      <span className="h-px flex-1 bg-[#3e2d1e]/45" />
    </div>
  );
}

/**
 * Hand-etched vintage mountain range silhouette for the bottom motto area.
 */
export function MountainMottoArtwork({
  className,
  ...props
}: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 150 42"
      fill="none"
      aria-hidden="true"
      className={className}
      {...props}
    >
      {/* Distant left & right foothills */}
      <path
        d="M14 35 L33 21 L45 29 L56 17 L75 7 L92 24 L103 15 L121 29 L136 35"
        stroke="#2c2117"
        strokeWidth="1.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Shaded slope faces */}
      <path
        d="M75 7 L78 16 L71 21 L76 28 L86 33 L92 24 Z"
        fill="#2c2117"
        fillOpacity="0.45"
      />
      <path
        d="M103 15 L106 23 L114 32 L121 29 Z"
        fill="#2c2117"
        fillOpacity="0.35"
      />
      <path
        d="M33 21 L35 28 L42 32 L45 29 Z"
        fill="#2c2117"
        fillOpacity="0.3"
      />
      <path
        d="M56 17 L59 24 L65 31 L61 21 Z"
        fill="#2c2117"
        fillOpacity="0.35"
      />
      {/* Hatching lines for woodcut texture */}
      <path
        d="M74 12 L83 22 M76 18 L86 27 M56 21 L63 29 M104 19 L115 29 M22 35 H128"
        stroke="#2c2117"
        strokeWidth="0.75"
        strokeLinecap="round"
        opacity="0.6"
      />
    </svg>
  );
}

/**
 * Delicate botanical-engraving butterfly ornament in the bottom-right corner.
 */
export function VintageButterfly({
  className,
  ...props
}: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 68 56"
      fill="none"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <g
        transform="rotate(-14 34 28)"
        stroke="#2a1f15"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* Left & right forewings */}
        <path
          d="M33 26 C26 11, 10 8, 9 19 C8 27, 19 30, 32 29 Z"
          fill="#b89564"
          fillOpacity="0.35"
          strokeWidth="1.2"
        />
        <path
          d="M35 26 C42 11, 58 8, 59 19 C60 27, 49 30, 36 29 Z"
          fill="#b89564"
          fillOpacity="0.35"
          strokeWidth="1.2"
        />
        {/* Left & right hindwings */}
        <path
          d="M32 29 C22 30, 14 37, 19 44 C24 49, 31 41, 33 34 Z"
          fill="#a37e4e"
          fillOpacity="0.3"
          strokeWidth="1.15"
        />
        <path
          d="M36 29 C46 30, 54 37, 49 44 C44 49, 37 41, 35 34 Z"
          fill="#a37e4e"
          fillOpacity="0.3"
          strokeWidth="1.15"
        />
        {/* Delicate wing veins */}
        <path
          d="M31 25 C24 20, 17 16, 13 17 M31 27 C23 25, 16 24, 12 23 M37 25 C44 20, 51 16, 55 17 M37 27 C45 25, 52 24, 56 23 M31 31 C26 35, 22 39, 21 42 M37 31 C42 35, 46 39, 47 42"
          strokeWidth="0.7"
          opacity="0.72"
        />
        {/* Wing edge spots */}
        <circle cx="13.5" cy="14.5" r="0.9" fill="#2a1f15" stroke="none" />
        <circle cx="54.5" cy="14.5" r="0.9" fill="#2a1f15" stroke="none" />
        <circle cx="20.5" cy="40.5" r="0.8" fill="#2a1f15" stroke="none" />
        <circle cx="47.5" cy="40.5" r="0.8" fill="#2a1f15" stroke="none" />
        {/* Body & head */}
        <ellipse cx="34" cy="28" rx="1.6" ry="8.5" fill="#2a1f15" strokeWidth="0.8" />
        <circle cx="34" cy="18.5" r="1.5" fill="#2a1f15" />
        {/* Antennae */}
        <path d="M33.3 17.5 C31 12, 28 10, 26 10.5" strokeWidth="0.85" />
        <path d="M34.7 17.5 C37 12, 40 10, 42 10.5" strokeWidth="0.85" />
      </g>
    </svg>
  );
}

/**
 * Solid dark ink padlock icon matching the reference card.
 */
export function VintageLockIcon({
  className,
  ...props
}: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M6.5 8V6.25a3.5 3.5 0 1 1 7 0V8h.75A1.75 1.75 0 0 1 16 9.75v6A1.75 1.75 0 0 1 14.25 17.5h-8.5A1.75 1.75 0 0 1 4 15.75v-6A1.75 1.75 0 0 1 5.75 8H6.5Zm1.5-1.75a2 2 0 1 1 4 0V8H8V6.25Zm2.75 5.75a.75.75 0 1 0-1.5 0v1.75a.75.75 0 0 0 1.5 0V12Z"
      />
    </svg>
  );
}

export function GoogleMonochromeGlyph({
  className,
  ...props
}: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M21.805 10.023H12.18v3.955h5.54c-.239 1.28-.965 2.365-2.055 3.095v2.567h3.32c1.94-1.787 3.06-4.42 3.06-7.55 0-.704-.063-1.384-.24-2.067Z" />
      <path d="M12.18 22c2.77 0 5.093-.918 6.79-2.487l-3.32-2.567c-.918.616-2.094.98-3.47.98-2.67 0-4.93-1.802-5.74-4.225H3.01v2.65C4.7 19.708 8.172 22 12.18 22Z" />
      <path d="M6.44 13.701a5.988 5.988 0 0 1 0-3.802V7.249H3.01a9.992 9.992 0 0 0 0 9.102l3.43-2.65Z" />
      <path d="M12.18 5.674c1.506 0 2.858.518 3.922 1.535l2.942-2.942C17.268 2.613 14.945 1.6 12.18 1.6 8.172 1.6 4.7 3.892 3.01 7.249l3.43 2.65c.81-2.423 3.07-4.225 5.74-4.225Z" />
    </svg>
  );
}

export function AppleMonochromeGlyph({
  className,
  ...props
}: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M16.365 12.825c-.022-2.297 1.874-3.404 1.96-3.457-1.07-1.563-2.73-1.778-3.314-1.8-1.394-.146-2.747.834-3.457.834-.724 0-1.82-.818-3.001-.795-1.522.023-2.945.904-3.727 2.273-1.61 2.79-.41 6.893 1.135 9.152.773 1.106 1.676 2.342 2.86 2.298 1.158-.047 1.591-.738 2.989-.738 1.384 0 1.787.738 2.995.71 1.242-.02 2.025-1.11 2.775-2.222.897-1.287 1.257-2.555 1.273-2.62-.028-.012-2.464-.94-2.488-3.635ZM14.093 6.085c.624-.778 1.05-1.838.932-2.915-.903.04-2.03.621-2.679 1.38-.574.669-1.087 1.763-.954 2.81 1.013.077 2.054-.51 2.701-1.275Z" />
    </svg>
  );
}

export function MicrosoftMonochromeGlyph({
  className,
  ...props
}: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
      {...props}
    >
      <path d="M3 3h8.5v8.5H3V3Zm9.5 0H21v8.5h-8.5V3ZM3 12.5h8.5V21H3v-8.5Zm9.5 0H21V21h-8.5v-8.5Z" />
    </svg>
  );
}
