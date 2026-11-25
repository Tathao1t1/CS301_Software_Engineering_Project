import React, { useState } from 'react';

interface SnowLearningLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
}

export const SnowLearningLogo: React.FC<SnowLearningLogoProps> = ({
  size = 'md',
  showWordmark = true,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const boxClass =
    size === 'sm'
      ? 'w-8 h-8 rounded-lg'
      : size === 'lg'
        ? 'w-11 h-11 rounded-2xl'
        : 'w-9 h-9 rounded-xl';

  const textClass =
    size === 'sm'
      ? 'text-sm'
      : size === 'lg'
        ? 'text-lg'
        : 'text-base';

  return (
    <span className="inline-flex items-center gap-2.5 shrink-0">
      <span
        className={`${boxClass} bg-white border border-[var(--sl-border)] overflow-hidden flex items-center justify-center shrink-0 shadow-2xs`}
      >
        {!imgFailed ? (
          <img
            src="/assets/aistudio/image_e265600a.png"
            alt="SnowLearning logo"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-contain p-0.5"
          />
        ) : (
          <span className="font-display font-bold text-xs text-[#0D223D]">SL</span>
        )}
      </span>
      {showWordmark && (
        <span
          className={`font-display font-bold ${textClass} tracking-tight text-[var(--sl-ink)] whitespace-nowrap`}
        >
          SnowLearning
        </span>
      )}
    </span>
  );
};
