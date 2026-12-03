import React from 'react';

export interface MobileNavItem<T extends string> {
  id: T;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface MobileBottomNavProps<T extends string> {
  items: MobileNavItem<T>[];
  activeId: T;
  onSelect: (id: T) => void;
}

export function MobileBottomNav<T extends string>({
  items,
  activeId,
  onSelect,
}: MobileBottomNavProps<T>) {
  const count = Math.max(1, items.length);
  const foundIdx = items.findIndex((item) => item.id === activeId);
  const activeIdx = foundIdx >= 0 ? foundIdx : 0;

  return (
    <div className="md:hidden fixed bottom-2.5 left-3 right-3 z-40 pb-safe pointer-events-none">
      <nav
        aria-label="Mobile bottom navigation"
        className="pointer-events-auto relative mx-auto max-w-md h-[74px] select-none"
      >
        {/* Layer 1: Outer hairline border shell (pill + sliding arch) */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-[60px] rounded-[22px] bg-white/[0.14] shadow-[0_12px_28px_rgba(0,0,0,0.85)] pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-5 bottom-0 h-[74px] pointer-events-none"
        >
          <div
            style={{
              width: `${100 / count}%`,
              transform: `translateX(${activeIdx * 100}%)`,
            }}
            className="relative h-full transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
          >
            <svg
              width="66"
              height="16"
              viewBox="0 0 66 16"
              aria-hidden="true"
              className="absolute left-1/2 -translate-x-1/2 bottom-[59px]"
            >
              <path
                d="M 0 16 C 14 16, 18 1.2, 33 1.2 C 48 1.2, 52 16, 66 16 Z"
                fill="rgba(255,255,255,0.16)"
              />
            </svg>
          </div>
        </div>

        {/* Layer 2: Inner dark obsidian fill (1.2px inset to mask seam cleanly) */}
        <div
          aria-hidden="true"
          className="absolute inset-x-[1.2px] bottom-[1.2px] h-[57.6px] rounded-[21px] bg-[#111116] pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-5 bottom-0 h-[74px] pointer-events-none"
        >
          <div
            style={{
              width: `${100 / count}%`,
              transform: `translateX(${activeIdx * 100}%)`,
            }}
            className="relative h-full transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
          >
            <svg
              width="64"
              height="15"
              viewBox="0 0 64 15"
              aria-hidden="true"
              className="absolute left-1/2 -translate-x-1/2 bottom-[58.5px]"
            >
              <path
                d="M 0 15 C 13.5 15, 17.5 1.2, 32 1.2 C 46.5 1.2, 50.5 15, 64 15 Z"
                fill="#111116"
              />
            </svg>

            {/* Sliding raised purple circular button */}
            <div className="absolute left-1/2 -translate-x-1/2 bottom-[20px] h-11 w-11 rounded-full bg-[#7C3AED] border border-violet-300/60 shadow-[0_6px_18px_rgba(124,58,237,0.5)]" />
          </div>
        </div>

        {/* Layer 3: Interactive tab buttons */}
        <div
          style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
          className="relative z-10 grid items-end h-[74px] px-5 pb-[7px]"
        >
          {items.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeId;

            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelect(item.id)}
                className="min-h-[54px] flex flex-col items-center justify-end gap-[2px] px-0.5 cursor-pointer"
              >
                <span
                  className={`h-6 w-6 flex items-center justify-center transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
                    active ? '-translate-y-[10px] scale-110 text-white' : 'translate-y-0 scale-100 text-zinc-400'
                  }`}
                >
                  <Icon className="h-[19px] w-[19px] pointer-events-none transition-colors duration-200" />
                </span>
                <span
                  className={`text-[10px] leading-[11px] tracking-tight whitespace-nowrap pointer-events-none transition-colors duration-200 ${
                    active ? 'text-violet-300 font-bold' : 'text-zinc-400 font-medium'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
