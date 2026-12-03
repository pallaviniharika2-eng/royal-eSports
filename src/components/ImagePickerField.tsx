import React, { useRef, useState } from 'react';
import { Upload, RotateCcw, Image as ImageIcon } from 'lucide-react';
import { compressImageToDataUrl } from '../lib/api';

interface ImagePickerFieldProps {
  label: string;
  value: string;
  fallbackPreview?: string;
  aspectClass?: string;
  onChange: (nextUrl: string) => void;
}

export const ImagePickerField: React.FC<ImagePickerFieldProps> = ({
  label,
  value,
  fallbackPreview,
  aspectClass = 'h-16 w-24',
  onChange,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [processing, setProcessing] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const previewSrc = value.trim() || fallbackPreview || '';

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLocalError(null);
    setProcessing(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, 900);
      onChange(dataUrl);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to load selected photo.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-xs font-medium text-zinc-300">{label}</label>
        {value.trim() && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="text-[11px] font-semibold text-zinc-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset Default</span>
          </button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div
          className={`${aspectClass} rounded-xl overflow-hidden bg-[#050505] border border-white/15 shrink-0 flex items-center justify-center`}
        >
          {previewSrc ? (
            <img
              src={previewSrc}
              alt={label}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover pointer-events-none"
            />
          ) : (
            <ImageIcon className="h-5 w-5 text-zinc-500" />
          )}
        </div>

        <div className="flex-1 space-y-2 min-w-0">
          <div className="flex items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={processing}
              onClick={() => inputRef.current?.click()}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white hover:bg-zinc-200 disabled:opacity-60 text-black text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{processing ? 'Processing...' : 'Upload Photo'}</span>
            </button>
            <input
              type="text"
              value={value.startsWith('data:') ? '' : value}
              onChange={(e) => onChange(e.target.value)}
              placeholder={
                value.startsWith('data:')
                  ? 'Custom uploaded photo active (or paste https:// URL)'
                  : 'Or paste https:// image URL...'
              }
              className="flex-1 min-w-0 min-h-[38px] rounded-xl bg-[#050505] border border-white/15 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-white"
            />
          </div>
          {localError && <p className="text-[11px] text-zinc-300">{localError}</p>}
        </div>
      </div>
    </div>
  );
};
