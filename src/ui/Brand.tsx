import React from 'react';

interface LogoProps {
  compact?: boolean;
  className?: string;
}

/**
 * Clean Hype Check SVG logo: magnifying glass with rising price line and check mark.
 * Adapts automatically to dark and light themes via CSS variables.
 */
export const HypeCheckLogo: React.FC<LogoProps> = ({ compact = false, className = '' }) => (
  <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
    <svg
      width={compact ? 30 : 36}
      height={compact ? 30 : 36}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect
        x="1.5"
        y="1.5"
        width="33"
        height="33"
        rx="8"
        fill="var(--hc-surface)"
        stroke="var(--hc-border)"
        strokeWidth="2"
      />
      <circle
        cx="15.5"
        cy="15.5"
        r="9.2"
        fill="var(--hc-bg)"
        stroke="var(--hc-text)"
        strokeWidth="2.2"
      />
      {/* Rising price line + check mark */}
      <path
        d="M10.2 18.2 L13.4 15.2 L15.6 17.0 L20.4 11.4"
        stroke="var(--hc-mint)"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M17.6 11.4 H20.7 V14.5"
        stroke="var(--hc-mint)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Handle */}
      <line
        x1="22.4"
        y1="22.4"
        x2="29.5"
        y2="29.5"
        stroke="var(--hc-mint)"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
    </svg>
    <span className="font-display text-lg sm:text-xl tracking-tight text-[var(--hc-text)]">
      Hype{' '}
      <span className="text-[var(--hc-mint)]">Check</span>
    </span>
  </div>
);

interface MascotProps {
  mood?: 'idle' | 'scanning' | 'held_up' | 'mixed' | 'failed';
  size?: number;
  className?: string;
}

/**
 * "Lens" — original friendly magnifying-glass mascot with a shield-check reflection on the glass.
 */
export const LensMascot: React.FC<MascotProps> = ({
  mood = 'idle',
  size = 76,
  className = '',
}) => {
  const accent =
    mood === 'held_up'
      ? 'var(--hc-mint)'
      : mood === 'mixed'
        ? 'var(--hc-amber)'
        : mood === 'failed'
          ? 'var(--hc-coral)'
          : 'var(--hc-mint)';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={`Lens mascot (${mood.replace('_', ' ')})`}
      className={`${mood === 'scanning' ? 'animate-lens-scan' : ''} ${className}`}
    >
      {/* Handle */}
      <path
        d="M65 65 L84 84"
        stroke="var(--hc-text)"
        strokeWidth="10"
        strokeLinecap="round"
      />
      <path
        d="M66 66 L83 83"
        stroke={accent}
        strokeWidth="5.5"
        strokeLinecap="round"
      />
      {/* Outer rim */}
      <circle
        cx="42"
        cy="42"
        r="30"
        fill="var(--hc-surface-2)"
        stroke="var(--hc-text)"
        strokeWidth="4.5"
      />
      {/* Inner glass */}
      <circle
        cx="42"
        cy="42"
        r="24"
        fill="var(--hc-bg)"
        stroke={accent}
        strokeWidth="2"
      />
      {/* Shield-check glint top-right of glass */}
      <path
        d="M52 24 L59 26.5 V32.2 C59 36.2 56.2 39.2 52 40.6 C47.8 39.2 45 36.2 45 32.2 V26.5 L52 24 Z"
        fill={accent}
        fillOpacity="0.18"
        stroke={accent}
        strokeWidth="1.6"
      />
      <path
        d="M49.2 32.2 L51.3 34.3 L55.2 30.2"
        stroke={accent}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Friendly eyes */}
      <circle cx="32" cy="40" r="3.4" fill="var(--hc-text)" />
      <circle cx="33.2" cy="38.8" r="1.1" fill="var(--hc-bg)" />
      <circle cx="46" cy="40" r="3.4" fill="var(--hc-text)" />
      <circle cx="47.2" cy="38.8" r="1.1" fill="var(--hc-bg)" />

      {/* Expression */}
      {mood === 'failed' ? (
        <path
          d="M33 54 Q39 49 45 54"
          stroke="var(--hc-coral)"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      ) : mood === 'mixed' ? (
        <line
          x1="33"
          y1="52"
          x2="45"
          y2="52"
          stroke="var(--hc-amber)"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      ) : mood === 'scanning' ? (
        <circle
          cx="39"
          cy="52"
          r="3.2"
          stroke="var(--hc-violet)"
          strokeWidth="2.4"
        />
      ) : (
        <path
          d="M32 50 Q39 57 46 50"
          stroke={accent}
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
};
