import React from 'react';

export type PandaMood = 'open' | 'half' | 'closed' | 'angry';

interface ArmTransform {
  left: string;
  right: string;
}

class PandaKinematics {
  static getArmTransforms(mood: PandaMood): ArmTransform {
    if (mood === 'closed') {
      // Both paws sweep smoothly upward around shoulder pivots (42, 138) & (158, 138)
      // to gently cover the left eye (72, 68) and right eye (128, 68).
      return {
        left: 'translate(2px, -8px) rotate(24deg)',
        right: 'translate(-2px, -8px) rotate(-24deg)',
      };
    }
    if (mood === 'angry') {
      return {
        left: 'translate(1px, 64px) rotate(20deg)',
        right: 'translate(-1px, 64px) rotate(-20deg)',
      };
    }
    // Resting pose: both sculpted paws sit naturally along the top rim of the auth card.
    return {
      left: 'translate(3px, 69px) rotate(22deg)',
      right: 'translate(-3px, 69px) rotate(-22deg)',
    };
  }

  static getEyeState(mood: PandaMood) {
    return {
      gazeY: mood === 'half' ? 3.2 : mood === 'angry' ? 0.5 : 0,
      lidOffsetY: mood === 'half' ? 0 : mood === 'angry' ? -5.5 : -17,
      pupilScale: mood === 'angry' ? 0.88 : 1,
      showClosedArcs: mood === 'closed',
    };
  }
}

interface PandaPawArmProps {
  side: 'left' | 'right';
  transform: string;
}

const PandaPawArm: React.FC<PandaPawArmProps> = ({ side, transform }) => {
  const isLeft = side === 'left';
  const pivotX = isLeft ? 42 : 158;
  const pawX = pivotX;
  const pawY = 74;

  // Slightly mirror thumb contour so both paws read as natural left & right hands
  const dir = isLeft ? 1 : -1;

  return (
    <g
      style={{
        transform,
        transformOrigin: `${pivotX}px 138px`,
        transition: 'transform 520ms cubic-bezier(0.34, 1.32, 0.64, 1)',
      }}
    >
      {/* Continuous tapered arm extending down behind the card rim so it never disconnects */}
      <path
        d={`
          M ${pivotX - 18} 214
          C ${pivotX - 20} 170, ${pivotX - 17} 118, ${pivotX - 15} ${pawY + 8}
          C ${pivotX - 14} ${pawY - 6}, ${pivotX + 14} ${pawY - 6}, ${pivotX + 15} ${pawY + 8}
          C ${pivotX + 17} 118, ${pivotX + 20} 170, ${pivotX + 18} 214
          Z
        `}
        fill="#1d1d21"
        stroke="#2f323b"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />

      {/* Soft outer fur highlight along the arm for depth */}
      <path
        d={`M ${pivotX - dir * 11} 176 C ${pivotX - dir * 11} 136, ${pivotX - dir * 10} 102, ${pivotX - dir * 9} ${pawY + 12}`}
        fill="none"
        stroke="#393d48"
        strokeWidth="3.2"
        strokeLinecap="round"
        opacity="0.45"
      />

      {/* Plump rounded panda paw palm connected seamlessly to the wrist */}
      <ellipse
        cx={pawX}
        cy={pawY + 1}
        rx="18.5"
        ry="15.5"
        fill="#1d1d21"
        stroke="#343842"
        strokeWidth="1.1"
      />

      {/* Four sculpted finger bumps along the upper curve of the paw */}
      <circle cx={pawX - 11.5 * dir} cy={pawY - 9} r="5.6" fill="#1d1d21" />
      <circle cx={pawX - 4 * dir} cy={pawY - 12.2} r="5.8" fill="#1d1d21" />
      <circle cx={pawX + 4.2 * dir} cy={pawY - 11.8} r="5.7" fill="#1d1d21" />
      <circle cx={pawX + 11.6 * dir} cy={pawY - 7.6} r="5.2" fill="#1d1d21" />

      {/* Cute subtle paw pads (soft muted rose matching the cheeks) */}
      <g opacity="0.88">
        <ellipse cx={pawX} cy={pawY + 3.5} rx="8.2" ry="6" fill="#e7a4b2" />
        <ellipse
          cx={pawX - 10 * dir}
          cy={pawY - 7.5}
          rx="3"
          ry="3.4"
          transform={`rotate(${-18 * dir} ${pawX - 10 * dir} ${pawY - 7.5})`}
          fill="#e7a4b2"
        />
        <ellipse cx={pawX - 3.3 * dir} cy={pawY - 10.6} rx="3" ry="3.6" fill="#e7a4b2" />
        <ellipse cx={pawX + 3.8 * dir} cy={pawY - 10.2} rx="3" ry="3.5" fill="#e7a4b2" />
        <ellipse
          cx={pawX + 10.2 * dir}
          cy={pawY - 6.2}
          rx="2.7"
          ry="3.1"
          transform={`rotate(${20 * dir} ${pawX + 10.2 * dir} ${pawY - 6.2})`}
          fill="#e7a4b2"
        />
      </g>
    </g>
  );
};

// Sits on the auth card: looks down on email, smoothly raises paws over eyes on password, frowns on errors.
export const Panda: React.FC<{ mood: PandaMood; className?: string }> = ({
  mood,
  className = 'mx-auto -mb-px relative z-10 w-44 pointer-events-none',
}) => {
  const angry = mood === 'angry';
  const arms = PandaKinematics.getArmTransforms(mood);
  const eyeState = PandaKinematics.getEyeState(mood);

  return (
    <svg
      viewBox="0 0 200 156"
      className={`${className} overflow-hidden select-none`}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="pandaCheekGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#f9a8b4" stopOpacity="0.82" />
          <stop offset="100%" stopColor="#f9a8b4" stopOpacity="0" />
        </radialGradient>
        <clipPath id="pandaLeftEyeClip">
          <ellipse cx="72" cy="68" rx="11.2" ry="12" />
        </clipPath>
        <clipPath id="pandaRightEyeClip">
          <ellipse cx="128" cy="68" rx="11.2" ry="12" />
        </clipPath>
      </defs>

      {/* Cozy dark shoulders & torso anchored cleanly behind the card top edge */}
      <path
        d="M 16 160 C 18 122, 50 108, 100 108 C 150 108, 182 122, 184 160 Z"
        fill="#1d1d21"
      />
      {/* White belly fur */}
      <ellipse cx="100" cy="152" rx="34" ry="34" fill="#f7faf8" />
      {/* Subtle rounded collar shirt line */}
      <path
        d="M 78 119 L 100 127 L 122 119 L 112 132 L 100 127 L 88 132 Z"
        fill="#eef2f6"
      />
      {/* Signature CryptoChat blue necktie */}
      <g>
        <path d="M 94 124 L 106 124 L 103.5 131.5 L 96.5 131.5 Z" fill="#1d4ed8" />
        <path d="M 96.5 131.5 L 103.5 131.5 L 107.5 156 L 92.5 156 Z" fill="#2563eb" />
        <path d="M 99 133 L 102 133 L 103 156 L 100 156 Z" fill="#3b82f6" opacity="0.55" />
      </g>

      {/* Ears with subtle expressive tilt on error */}
      <g
        style={{
          transformOrigin: '50px 34px',
          transform: angry ? 'rotate(-6deg)' : mood === 'closed' ? 'rotate(-3deg)' : 'rotate(0deg)',
          transition: 'transform 380ms ease-out',
        }}
      >
        <circle cx="48" cy="29" r="20" fill="#1d1d21" />
        <circle cx="49" cy="31" r="10.5" fill="#2f313a" />
      </g>
      <g
        style={{
          transformOrigin: '150px 34px',
          transform: angry ? 'rotate(6deg)' : mood === 'closed' ? 'rotate(3deg)' : 'rotate(0deg)',
          transition: 'transform 380ms ease-out',
        }}
      >
        <circle cx="152" cy="29" r="20" fill="#1d1d21" />
        <circle cx="151" cy="31" r="10.5" fill="#2f313a" />
      </g>

      {/* Soft head contour (subtle cute cheeks rather than a stark ellipse) */}
      <g
        style={{
          transformOrigin: '100px 116px',
          transform: mood === 'half' ? 'translateY(1.5px)' : mood === 'closed' ? 'translateY(-1px)' : 'translateY(0px)',
          transition: 'transform 420ms cubic-bezier(0.34, 1.3, 0.64, 1)',
        }}
      >
        <path
          d="M 100 21 C 141 21, 165 44, 165 76 C 165 106, 138 122, 100 122 C 62 122, 35 106, 35 76 C 35 44, 59 21, 100 21 Z"
          fill="#f7faf8"
        />
        {/* Subtle lower chin depth shading */}
        <path
          d="M 42 94 C 52 112, 74 120, 100 120 C 126 120, 148 112, 158 94 C 149 115, 126 122, 100 122 C 74 122, 51 115, 42 94 Z"
          fill="#e2e8f0"
          opacity="0.7"
        />

        {/* Authentic tilted teardrop panda eye patches */}
        <ellipse
          cx="70"
          cy="69"
          rx="20.5"
          ry="17"
          transform="rotate(-19 70 69)"
          fill="#1d1d21"
        />
        <ellipse
          cx="130"
          cy="69"
          rx="20.5"
          ry="17"
          transform="rotate(19 130 69)"
          fill="#1d1d21"
        />

        {/* Expressive symmetrical clipped eyes */}
        {[
          { cx: 72, clipId: 'pandaLeftEyeClip', side: -1 },
          { cx: 128, clipId: 'pandaRightEyeClip', side: 1 },
        ].map(({ cx, clipId, side }) => (
          <g key={clipId}>
            {eyeState.showClosedArcs ? (
              <path
                d={`M ${cx - 8} 69 Q ${cx} 62 ${cx + 8} 69`}
                fill="none"
                stroke="#f8fafc"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
            ) : (
              <g clipPath={`url(#${clipId})`}>
                {/* Clean white eye sclera */}
                <ellipse cx={cx} cy="68" rx="11.2" ry="12" fill="#ffffff" />
                {/* Pupil + iris + dual catchlights */}
                <g
                  style={{
                    transformOrigin: `${cx}px 68px`,
                    transform: `translateY(${eyeState.gazeY}px) scale(${eyeState.pupilScale})`,
                    transition: 'transform 280ms ease-out',
                  }}
                >
                  <ellipse
                    cx={cx}
                    cy="68.5"
                    rx="7"
                    ry="7.8"
                    fill={angry ? '#2a181c' : '#111318'}
                  />
                  {/* Soft lower iris reflection */}
                  <ellipse
                    cx={cx}
                    cy="72.4"
                    rx="4.2"
                    ry="2.2"
                    fill={angry ? '#7f1d1d' : '#3b4a62'}
                    opacity="0.55"
                  />
                  {/* Primary specular sparkle */}
                  <circle cx={cx + 2.6} cy="65.2" r="2.7" fill="#ffffff" />
                  {/* Tiny secondary catchlight */}
                  <circle cx={cx - 2.3} cy="71.2" r="1.2" fill="#ffffff" opacity="0.88" />
                </g>
                {/* Smooth descending upper eyelid (fur-patch colored) */}
                <rect
                  x={cx - 14}
                  y={52}
                  width={28}
                  height={16}
                  rx={6}
                  fill="#1d1d21"
                  style={{
                    transform: `translateY(${eyeState.lidOffsetY}px) rotate(${angry ? side * -12 : 0}deg)`,
                    transformOrigin: `${cx}px 60px`,
                    transition: 'transform 280ms ease-out',
                  }}
                />
              </g>
            )}
          </g>
        ))}

        {/* Cute angled eyebrows on error state */}
        <path
          d="M 55 46 L 80 54"
          stroke="#1d1d21"
          strokeWidth="5.2"
          strokeLinecap="round"
          style={{
            opacity: angry ? 1 : 0,
            transform: angry ? 'translateY(0px)' : 'translateY(-3px)',
            transition: 'opacity 220ms ease-out, transform 240ms ease-out',
          }}
        />
        <path
          d="M 145 46 L 120 54"
          stroke="#1d1d21"
          strokeWidth="5.2"
          strokeLinecap="round"
          style={{
            opacity: angry ? 1 : 0,
            transform: angry ? 'translateY(0px)' : 'translateY(-3px)',
            transition: 'opacity 220ms ease-out, transform 240ms ease-out',
          }}
        />

        {/* Soft rosy cheek blushes */}
        <ellipse cx="48" cy="87" rx="13" ry="8" fill="url(#pandaCheekGlow)" />
        <ellipse cx="152" cy="87" rx="13" ry="8" fill="url(#pandaCheekGlow)" />

        {/* Subtle muzzle cushion */}
        <ellipse cx="100" cy="89" rx="18" ry="11.5" fill="#f1f5f9" />

        {/* Rounded cute panda nose with soft specular highlight */}
        <path
          d="M 93 84.5 C 93 81.2, 107 81.2, 107 84.5 C 107 88.2, 102.5 91.5, 100 91.5 C 97.5 91.5, 93 88.2, 93 84.5 Z"
          fill="#1d1d21"
        />
        <ellipse cx="97.8" cy="83.6" rx="2.6" ry="1.1" fill="#525866" opacity="0.65" />

        {/* Expressive mouth */}
        <path
          d={
            angry
              ? 'M 91 103 Q 100 96 109 103'
              : mood === 'closed'
                ? 'M 94 98.5 Q 100 103.5 106 98.5'
                : 'M 89.5 96.5 Q 94.8 103 100 96.5 Q 105.2 103 110.5 96.5'
          }
          fill="none"
          stroke="#1d1d21"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>

      {/* Anatomically connected left & right arms with sculpted panda paws */}
      <PandaPawArm side="left" transform={arms.left} />
      <PandaPawArm side="right" transform={arms.right} />
    </svg>
  );
};
