import { useId } from "react";

function YouTubeMark({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 28 20" className={className} role="img" aria-label="YouTube">
      <path
        fill="#FF0000"
        d="M27.4 3.12A3.5 3.5 0 0 0 24.93.64C22.75 0 14 0 14 0S5.25 0 3.07.64A3.5 3.5 0 0 0 .6 3.12C0 5.31 0 10 0 10s0 4.69.6 6.88a3.5 3.5 0 0 0 2.47 2.48C5.25 20 14 20 14 20s8.75 0 10.93-.64a3.5 3.5 0 0 0 2.47-2.48C28 14.69 28 10 28 10s0-4.69-.6-6.88Z"
      />
      <path fill="#FFFFFF" d="M11.2 14.29V5.71L18.5 10Z" />
    </svg>
  );
}

function FacebookMark({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} role="img" aria-label="Facebook">
      <circle cx="12" cy="12" r="12" fill="#1877F2" />
      <path
        fill="#FFFFFF"
        d="M13.4 21v-7.2h2.4l.4-2.8h-2.8V9.2c0-.8.3-1.4 1.4-1.4h1.5V5.3c-.3 0-1.1-.1-2.2-.1-2.2 0-3.7 1.3-3.7 3.8V11H8v2.800h2.400V21Z"
      />
    </svg>
  );
}

function TwitchMark({ className }: { className: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} role="img" aria-label="Twitch">
      <path fill="#FFFFFF" d="M20.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z" />
      <path
        fill="#9146FF"
        d="M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z"
      />
    </svg>
  );
}

function InstagramMark({ className }: { className: string }) {
  const id = useId();
  const gradient = `ig-${id}`;
  return (
    <svg viewBox="0 0 24 24" className={className} role="img" aria-label="Instagram">
      <defs>
        <radialGradient id={gradient} cx="6.5" cy="25" r="30" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FFDC80" />
          <stop offset="0.1" stopColor="#FCAF45" />
          <stop offset="0.25" stopColor="#F77737" />
          <stop offset="0.4" stopColor="#F56040" />
          <stop offset="0.5" stopColor="#FD1D1D" />
          <stop offset="0.62" stopColor="#E1306C" />
          <stop offset="0.75" stopColor="#C13584" />
          <stop offset="0.9" stopColor="#833AB4" />
          <stop offset="1" stopColor="#5851DB" />
        </radialGradient>
      </defs>
      <rect width="24" height="24" rx="6" fill={`url(#${gradient})`} />
      <rect x="5" y="5" width="14" height="14" rx="4" fill="none" stroke="#FFFFFF" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="3.3" fill="none" stroke="#FFFFFF" strokeWidth="1.6" />
      <circle cx="16.3" cy="7.7" r="1" fill="#FFFFFF" />
    </svg>
  );
}

export const CHANNEL_MARKS = {
  youtube: YouTubeMark,
  facebook: FacebookMark,
  twitch: TwitchMark,
  instagram: InstagramMark,
};
