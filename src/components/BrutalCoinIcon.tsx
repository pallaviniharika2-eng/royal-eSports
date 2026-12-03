import React, { useId } from 'react';

interface BrutalCoinIconProps {
  className?: string;
}

/**
 * Gold Brutal Coin (BC) badge icon featuring three diagonal claw marks.
 */
export const BrutalCoinIcon: React.FC<BrutalCoinIconProps> = ({ className = 'h-4 w-4' }) => {
  const uid = useId().replace(/:/g, '');
  const rimGrad = `bc-rim-${uid}`;
  const faceGrad = `bc-face-${uid}`;
  const clawGrad = `bc-claw-${uid}`;

  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <linearGradient id={rimGrad} x1="4" y1="3" x2="28" y2="29" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="45%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#92400E" />
        </linearGradient>
        <radialGradient id={faceGrad} cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#FDE047" />
          <stop offset="55%" stopColor="#D97706" />
          <stop offset="100%" stopColor="#78350F" />
        </radialGradient>
        <linearGradient id={clawGrad} x1="8" y1="7" x2="24" y2="25" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#18181B" />
          <stop offset="100%" stopColor="#050505" />
        </linearGradient>
      </defs>

      {/* Outer gold coin rim */}
      <circle cx="16" cy="16" r="14.5" fill={`url(#${rimGrad})`} stroke="#FEF9C3" strokeOpacity="0.65" strokeWidth="1" />

      {/* Inner beveled medallion */}
      <circle cx="16" cy="16" r="11.2" fill={`url(#${faceGrad})`} stroke="#78350F" strokeWidth="1.1" />

      {/* Subtle specular arc */}
      <path
        d="M8.5 11.2A9.2 9.2 0 0 1 20.8 8.1"
        stroke="#FEF9C3"
        strokeOpacity="0.55"
        strokeWidth="1.2"
        strokeLinecap="round"
      />

      {/* Three diagonal beast claw marks slashed across coin face */}
      <path
        d="M9.2 13.8C11.4 10.7 13.8 8.9 16.5 7.9C14.7 10.6 12.6 12.8 10.3 15.1L9.2 13.8Z"
        fill={`url(#${clawGrad})`}
      />
      <path
        d="M9.6 20.1C12.8 15.1 16.5 11.6 21.1 9.1C18.3 13.3 15.1 16.9 11.1 21.6L9.6 20.1Z"
        fill={`url(#${clawGrad})`}
      />
      <path
        d="M14.3 23.6C17.2 19.6 20.1 16.4 23.1 14.1C20.9 17.6 18.4 20.8 15.7 24.4L14.3 23.6Z"
        fill={`url(#${clawGrad})`}
      />
    </svg>
  );
};
