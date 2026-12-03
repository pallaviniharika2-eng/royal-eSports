import React, { useEffect, useState } from 'react';
import { ASSETS } from '../lib/api';

interface PlayerAvatarProps {
  src?: string | null;
  name: string;
  sizeClass?: string;
  roundedClass?: string;
  textClass?: string;
}

export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  src,
  name,
  sizeClass = 'h-12 w-12',
  roundedClass = 'rounded-xl',
  textClass = 'text-sm',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const trimmed = src?.trim();
  const displaySrc = trimmed || ASSETS.avatarSniper;
  const initials =
    name
      .replace(/^BE丨/i, '')
      .trim()
      .slice(0, 2)
      .toUpperCase() || 'BE';

  if (imgFailed || !displaySrc) {
    return (
      <div
        className={`${sizeClass} ${roundedClass} bg-[#1C1C20] border border-white/20 flex items-center justify-center font-display font-bold text-white ${textClass} shrink-0 select-none`}
      >
        {initials}
      </div>
    );
  }

  return (
    <img
      src={displaySrc}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`${sizeClass} ${roundedClass} object-cover border border-white/20 bg-[#1C1C20] shrink-0 pointer-events-none`}
    />
  );
};
