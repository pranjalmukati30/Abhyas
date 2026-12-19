import React from 'react';
import type { NtaPaletteStatus } from '../types/exam';

interface NtaBadgeProps {
  status: NtaPaletteStatus;
  label: string | number;
  size?: 'sm' | 'md';
  isActive?: boolean;
}

/**
 * Exact polygon and circle indicators mirroring the NTA / TCS iON JEE Main palette:
 * - Not Visited: light grey rounded square
 * - Not Answered: red-orange downward slanted shape
 * - Answered: bright green upward slanted shape
 * - Marked for Review: purple circle
 * - Answered & Marked for Review: purple circle with tiny green check badge
 */
export const NtaBadge: React.FC<NtaBadgeProps> = ({
  status,
  label,
  size = 'md',
  isActive = false,
}) => {
  const width = size === 'sm' ? 32 : 36;
  const height = size === 'sm' ? 28 : 30;
  const fontSize = size === 'sm' ? 12 : 13;

  const activeRing = isActive
    ? 'outline outline-2 outline-[#0040ff] outline-offset-1 rounded-[3px]'
    : '';
  const activeCircleRing = isActive
    ? 'ring-2 ring-[#0040ff] ring-offset-1'
    : '';
  const activePolyFilter = isActive
    ? 'drop-shadow(0 0 0 1px #0040ff) brightness(0.95)'
    : undefined;

  if (status === 'not_visited') {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-[4px] border border-[#b0b0b0] bg-gradient-to-b from-[#f5f5f5] to-[#e0e0e0] text-[#222222] font-medium tabular-nums select-none ${activeRing}`}
        style={{ width, height, fontSize, lineHeight: 1 }}
      >
        {label}
      </span>
    );
  }

  if (status === 'not_answered') {
    return (
      <span
        className="relative inline-flex items-center justify-center text-white font-semibold tabular-nums select-none"
        style={{ width, height, fontSize, lineHeight: 1, filter: activePolyFilter }}
      >
        <svg viewBox="0 0 36 30" width={width} height={height} className="absolute inset-0">
          <path
            d="M 1 1 H 35 V 22 L 26 29 H 10 L 1 22 Z"
            fill="#e44d15"
            stroke={isActive ? '#0040ff' : '#b8380b'}
            strokeWidth={isActive ? '2' : '1'}
          />
        </svg>
        <span className="relative z-10 -mt-[2px]">{label}</span>
      </span>
    );
  }

  if (status === 'answered') {
    return (
      <span
        className="relative inline-flex items-center justify-center text-white font-semibold tabular-nums select-none"
        style={{ width, height, fontSize, lineHeight: 1, filter: activePolyFilter }}
      >
        <svg viewBox="0 0 36 30" width={width} height={height} className="absolute inset-0">
          <path
            d="M 1 29 H 35 V 8 L 26 1 H 10 L 1 8 Z"
            fill="#28b90d"
            stroke={isActive ? '#0040ff' : '#1f920a'}
            strokeWidth={isActive ? '2' : '1'}
          />
        </svg>
        <span className="relative z-10 mt-[2px]">{label}</span>
      </span>
    );
  }

  if (status === 'marked_for_review') {
    return (
      <span
        className={`inline-flex items-center justify-center rounded-full bg-gradient-to-b from-[#6b3fa0] to-[#4a217a] border border-[#3a1663] text-white font-semibold tabular-nums select-none ${activeCircleRing}`}
        style={{ width: height, height, fontSize, lineHeight: 1 }}
      >
        {label}
      </span>
    );
  }

  // answered_and_marked
  const circleSize = size === 'sm' ? 30 : 32;
  return (
    <span
      className={`relative inline-flex items-center justify-center rounded-full bg-gradient-to-b from-[#6b3fa0] to-[#4a217a] border border-[#3a1663] text-white font-semibold tabular-nums select-none shrink-0 ${activeCircleRing}`}
      style={{ width: circleSize, height: circleSize, fontSize, lineHeight: 1 }}
    >
      <span className="-ml-[1px]">{label}</span>
      <span
        aria-hidden="true"
        className="absolute -bottom-[2px] -right-[4px] w-[12px] h-[12px] rounded-[2px] bg-[#28b90d] border border-white flex items-center justify-center"
      >
        <svg viewBox="0 0 12 12" width="8" height="8" fill="none">
          <path d="M2 3h8M2 6h8M2 9h5" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </span>
    </span>
  );
};
