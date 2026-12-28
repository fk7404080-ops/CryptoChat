import React from 'react';

export type PandaMood = 'open' | 'half' | 'closed' | 'angry';

// Sits on the auth card: looks down on the email, covers its eyes on the password, frowns on errors.
export const Panda: React.FC<{ mood: PandaMood }> = ({ mood }) => {
  const hide = mood === 'closed';
  const angry = mood === 'angry';
  const down = mood === 'half' ? 6 : 0;
  return (
    <svg viewBox="0 0 180 150" className="mx-auto -mb-px relative z-10 w-44 pointer-events-none" aria-hidden="true">
      <ellipse cx="90" cy="150" rx="56" ry="50" fill="#1d1d21" />
      <ellipse cx="90" cy="152" rx="32" ry="38" fill="#f7faf8" />
      <g fill="#1d1d21" stroke="#5b6b62" strokeWidth="2">
        <circle cx="42" cy="28" r="19" />
        <circle cx="138" cy="28" r="19" />
      </g>
      <ellipse cx="90" cy="68" rx="62" ry="56" fill="#f7faf8" />
      <path d="M84 124h12l-3 7 6 19H81l6-19Z" fill="#2563eb" />
      {[64, 116].map((x) => (
        <g key={x}>
          <circle cx={x} cy="62" r="24" fill="#1d1d21" />
          <circle cx={x} cy="62" r="16" fill="#fff" />
          <circle cx={x} cy={63 + down} r="9" fill={angry ? '#b91c1c' : '#0b0b0d'} />
          <circle cx={x + 3} cy={59 + down} r="3.5" fill="#fff" />
          {mood === 'half' && <path d={`M${x - 17} 62a17 17 0 0 1 34 0Z`} fill="#1d1d21" />}
        </g>
      ))}
      {angry && <path d="M44 36l36 15M136 36l-36 15" stroke="#ef4444" strokeWidth="7" strokeLinecap="round" />}
      <g fill="#f9a8b4" opacity="0.7">
        <ellipse cx="44" cy="92" rx="9" ry="5" />
        <ellipse cx="136" cy="92" rx="9" ry="5" />
      </g>
      <ellipse cx="90" cy="88" rx="8" ry="6" fill="#1d1d21" />
      <path d={angry ? 'M80 108q10-10 20 0' : 'M79 98q5.5 8 11 0q5.5 8 11 0'} fill="none" stroke="#1d1d21" strokeWidth="2.5" strokeLinecap="round" />
      {[-1, 1].map((side) => (
        <ellipse
          key={side}
          rx="20"
          ry="37"
          fill="#2e2e34"
          stroke="#9fb3a8"
          strokeWidth="2"
          className="transition-transform duration-500 ease-out"
          style={{
            transform: hide
              ? `translate(${90 + side * 31}px, 66px) rotate(${-side * 40}deg)`
              : `translate(${90 + side * 60}px, 142px) rotate(${side * 25}deg)`,
          }}
        />
      ))}
    </svg>
  );
};
