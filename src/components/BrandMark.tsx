import React from 'react';

export const BrandMark: React.FC<{ className?: string }> = ({ className = 'w-6 h-6' }) => (
  <svg
    viewBox="0 0 28 28"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect
      x="2"
      y="2"
      width="24"
      height="24"
      rx="6"
      fill="#0d1424"
      stroke="#3b82f6"
      strokeWidth="1.5"
    />
    <path
      d="M10.5 12.25V10.5C10.5 8.567 12.067 7 14 7C15.933 7 17.5 8.567 17.5 10.5V12.25"
      stroke="#bfdbfe"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
    <rect
      x="8.75"
      y="12.25"
      width="10.5"
      height="8.25"
      rx="2"
      fill="#2563eb"
      stroke="#3b82f6"
      strokeWidth="1.25"
    />
    <circle cx="14" cy="16.25" r="1.25" fill="#070b16" />
  </svg>
);
