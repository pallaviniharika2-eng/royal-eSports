import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'full';
  appName?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  appName = 'ROYAL ESPORTS',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (!isInstallable && !isIOS) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'full' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full min-h-[46px] rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold px-4 py-2.5 flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-[0.98]"
        >
          <Download className="h-4 w-4 shrink-0" />
          <span>{isIOS ? `Install ${appName} on iPhone / iPad` : `Install ${appName} App`}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          aria-label={`Install ${appName} App`}
          title={`Install ${appName} App`}
          className="min-h-[34px] px-2.5 py-1 rounded-full bg-violet-600/20 hover:bg-violet-600/35 border border-violet-400/40 text-violet-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer active:scale-95 whitespace-nowrap"
        >
          <Download className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">Install</span>
        </button>
      )}

      {showIOSGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Install ${appName} on iOS`}
          onClick={() => setShowIOSGuide(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-[#111113] border border-white/20 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-xl font-bold text-white">Install {appName}</h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install instructions"
                className="h-8 w-8 rounded-lg bg-[#1C1C20] border border-white/15 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs text-zinc-300 leading-relaxed">
              <p className="flex items-center gap-2">
                <span className="inline-flex h-5 w-5 rounded-full bg-violet-500/20 text-violet-200 font-bold items-center justify-center shrink-0">
                  1
                </span>
                <span>
                  Tap the <strong className="text-white inline-flex items-center gap-1"><Share className="h-3 w-3 inline" /> Share</strong> button in Safari.
                </span>
              </p>
              <p className="flex items-center gap-2">
                <span className="inline-flex h-5 w-5 rounded-full bg-violet-500/20 text-violet-200 font-bold items-center justify-center shrink-0">
                  2
                </span>
                <span>
                  Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full min-h-[42px] rounded-xl bg-white hover:bg-zinc-200 text-black text-xs font-bold cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
