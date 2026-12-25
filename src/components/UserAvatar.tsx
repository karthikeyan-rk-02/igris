import { useEffect, useState } from 'react';
import { IGRIS_EMBLEM_SRC } from './BrandMark.tsx';

export type AvatarSize = 'sm' | 'md' | 'lg' | 'xl';

interface UserAvatarProps {
  src?: string | null;
  alt: string;
  size?: AvatarSize;
  className?: string;
}

const SIZE_CLASSES: Record<AvatarSize, { frame: string; crest: string }> = {
  sm: { frame: 'h-8 w-8', crest: 'h-6 w-6' },
  md: { frame: 'h-10 w-10', crest: 'h-7 w-7' },
  lg: { frame: 'h-16 w-16', crest: 'h-11 w-11' },
  xl: { frame: 'h-28 w-28', crest: 'h-20 w-20' },
};

/**
 * Displays the user's synced profile picture, or falls back to the default
 * IGRIS knight avatar when no custom image is set or loading fails.
 */
export function UserAvatar({ src, alt, size = 'sm', className = '' }: UserAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [crestFailed, setCrestFailed] = useState(false);

  const normalizedSrc = src?.trim() || null;

  useEffect(() => {
    if (failedSrc && failedSrc !== normalizedSrc) {
      setFailedSrc(null);
    }
  }, [normalizedSrc, failedSrc]);

  const showCustomImage = Boolean(normalizedSrc && failedSrc !== normalizedSrc);
  const dims = SIZE_CLASSES[size];

  if (showCustomImage && normalizedSrc) {
    return (
      <img
        src={normalizedSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailedSrc(normalizedSrc)}
        className={`${dims.frame} shrink-0 rounded-full border border-[var(--border-color)] bg-[var(--bg-secondary)] object-cover ${className}`}
      />
    );
  }

  return (
    <div
      role="img"
      aria-label={alt}
      className={`${dims.frame} shrink-0 flex items-center justify-center rounded-full border border-[var(--border-color)] bg-[#0B1224] ring-1 ring-inset ring-[#3B82F6]/20 ${className}`}
    >
      {!crestFailed ? (
        <img
          src={IGRIS_EMBLEM_SRC}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          onError={() => setCrestFailed(true)}
          className={`${dims.crest} object-contain`}
        />
      ) : (
        <span className="font-display text-xs font-bold text-[#DC2626]" aria-hidden="true">
          I
        </span>
      )}
    </div>
  );
}
