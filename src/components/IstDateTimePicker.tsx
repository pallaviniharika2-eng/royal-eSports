import React, { useMemo } from 'react';
import { Calendar, Clock } from 'lucide-react';
import { formatMatchTime, isoToIstParts, istPartsToIso } from '../lib/api';

interface IstDateTimePickerProps {
  value: string;
  onChange: (nextIso: string) => void;
  label?: string;
  idPrefix?: string;
}

const HOURS_12 = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const MINUTES_60 = Array.from({ length: 60 }, (_, idx) => idx);

export const IstDateTimePicker: React.FC<IstDateTimePickerProps> = ({
  value,
  onChange,
  label = 'Start Date & Time (IST)',
  idPrefix = 'match-time',
}) => {
  const parts = useMemo(() => isoToIstParts(value), [value]);
  const previewIso = useMemo(() => istPartsToIso(parts), [parts]);

  const handleDateChange = (nextDate: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) return;
    onChange(istPartsToIso({ ...parts, date: nextDate }));
  };

  const handleHourChange = (nextHour: number) => {
    onChange(istPartsToIso({ ...parts, hour12: nextHour }));
  };

  const handleMinuteChange = (nextMinute: number) => {
    onChange(istPartsToIso({ ...parts, minute: nextMinute }));
  };

  const handlePeriodChange = (nextPeriod: 'AM' | 'PM') => {
    onChange(istPartsToIso({ ...parts, period: nextPeriod }));
  };

  const handleShiftHours = (hoursToAdd: number) => {
    const baseMs = new Date(previewIso).getTime();
    const safeMs = Number.isNaN(baseMs) ? Date.now() : baseMs;
    onChange(new Date(safeMs + hoursToAdd * 3_600_000).toISOString());
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor={`${idPrefix}-date`}
          className="text-xs font-medium text-zinc-300 inline-flex items-center gap-1.5"
        >
          <Clock className="h-3.5 w-3.5 text-violet-400 shrink-0" />
          <span>{label}</span>
        </label>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleShiftHours(1)}
            className="min-h-[26px] px-2 rounded-lg bg-[#1C1C20] hover:bg-[#7C3AED] border border-white/15 text-[11px] font-mono font-semibold text-zinc-200 hover:text-white transition-colors cursor-pointer"
          >
            +1 Hour
          </button>
          <button
            type="button"
            onClick={() => handleShiftHours(24)}
            className="min-h-[26px] px-2 rounded-lg bg-[#1C1C20] hover:bg-[#7C3AED] border border-white/15 text-[11px] font-mono font-semibold text-zinc-200 hover:text-white transition-colors cursor-pointer"
          >
            +1 Day
          </button>
          <span className="text-[11px] font-mono text-violet-300 tabular-nums">
            {formatMatchTime(previewIso)} IST
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
        <div className="sm:col-span-5 relative">
          <Calendar className="h-3.5 w-3.5 text-zinc-400 pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            id={`${idPrefix}-date`}
            type="date"
            aria-label={`${label} Date`}
            value={parts.date}
            onChange={(e) => handleDateChange(e.target.value)}
            className="w-full min-h-[44px] rounded-xl bg-[#050505] border border-white/15 pl-8 pr-2.5 py-2 text-sm font-mono text-white focus:outline-none focus:border-violet-400"
          />
        </div>

        <div className="sm:col-span-7 flex items-center gap-1.5">
          <select
            id={`${idPrefix}-hour`}
            aria-label={`${label} Hour`}
            value={parts.hour12}
            onChange={(e) => handleHourChange(Number(e.target.value))}
            className="flex-1 min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-2.5 py-2 text-sm font-mono font-bold text-white text-center focus:outline-none focus:border-violet-400 cursor-pointer"
          >
            {HOURS_12.map((h) => (
              <option key={h} value={h}>
                {String(h).padStart(2, '0')}
              </option>
            ))}
          </select>

          <span className="text-sm font-mono font-bold text-zinc-400 select-none">:</span>

          <select
            id={`${idPrefix}-minute`}
            aria-label={`${label} Minute`}
            value={parts.minute}
            onChange={(e) => handleMinuteChange(Number(e.target.value))}
            className="flex-1 min-h-[44px] rounded-xl bg-[#050505] border border-white/15 px-2.5 py-2 text-sm font-mono font-bold text-white text-center focus:outline-none focus:border-violet-400 cursor-pointer"
          >
            {MINUTES_60.map((m) => (
              <option key={m} value={m}>
                {String(m).padStart(2, '0')}
              </option>
            ))}
          </select>

          <div
            role="group"
            aria-label={`${label} AM or PM`}
            className="inline-flex rounded-xl bg-[#050505] border border-white/15 p-0.5 shrink-0"
          >
            {(['AM', 'PM'] as const).map((period) => {
              const active = parts.period === period;
              return (
                <button
                  key={period}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handlePeriodChange(period)}
                  className={`min-h-[38px] px-3 rounded-[9px] text-xs font-mono font-bold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#7C3AED] text-white shadow-sm'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {period}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
