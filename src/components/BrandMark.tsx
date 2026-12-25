import { useState } from 'react';

export const IGRIS_EMBLEM_SRC = '/assets/aistudio/83b2637f-3cf8-4495-8e95-cf30ea9dbe71_aff6a321.png';
export const IGRIS_HERO_SRC = '/src/assets/images/igris_knight_hero_1798175233496.jpg';
export const IGRIS_BG_SRC = '/src/assets/images/igris_monolith_bg_1798175234161.jpg';

interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
}

export function BrandMark({ size = 'md', showWordmark = true, className = '' }: BrandMarkProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const dims =
    size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-16 w-16' : 'h-8 w-8';

  const textSize =
    size === 'sm'
      ? 'text-[14px] tracking-[0.2em]'
      : size === 'lg'
        ? 'text-2xl tracking-[0.24em]'
        : 'text-[15px] tracking-[0.2em]';

  return (
    <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <div className={`${dims} shrink-0 flex items-center justify-center`}>
        {!imgFailed ? (
          <img
            src={IGRIS_EMBLEM_SRC}
            alt="IGRIS crest"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-contain"
          />
        ) : (
          <span className="font-display font-bold text-[#DC2626] text-base">I</span>
        )}
      </div>

      {showWordmark && (
        <span
          className={`font-display font-semibold uppercase whitespace-nowrap shrink-0 text-[var(--text-primary)] ${textSize}`}
        >
          IGRIS
        </span>
      )}
    </div>
  );
}
