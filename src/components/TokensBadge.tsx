import type { MouseEvent } from 'react';
import { Plus } from 'lucide-react';

interface TokensBadgeProps {
  balance?: number;
  size?: 'sm' | 'md';
  onClick?: (e: MouseEvent<HTMLElement>) => void;
  title?: string;
}

/**
 * Matches the MegaPersonals "Tokens" profile indicator:
 * "Tokens" micro-label above a warm beige capsule showing the balance,
 * paired with a gold "M" coin and green "+" badge on the right.
 */
export function TokensBadge({
  balance = 0,
  size = 'md',
  onClick,
  title = 'Generated Profile Tokens',
}: TokensBadgeProps) {
  const isSm = size === 'sm';
  const Wrapper = onClick ? 'button' : 'div';

  return (
    <Wrapper
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      title={title}
      className={`inline-flex flex-col items-start select-none ${
        onClick ? 'cursor-pointer group focus:outline-none' : ''
      }`}
    >
      <span
        className={`${
          isSm ? 'text-[9px] ml-1.5 mb-0.5' : 'text-[11px] ml-2 mb-0.5'
        } font-semibold tracking-tight leading-none text-slate-800 dark:text-amber-100`}
      >
        Tokens
      </span>

      <div className="relative inline-flex items-center">
        <div
          className={`inline-flex items-center justify-start rounded-full border border-[#b9ad97] bg-[#e6decb] shadow-[inset_0_1px_1px_rgba(255,255,255,0.65)] ${
            isSm ? 'h-6 min-w-[56px] pl-2.5 pr-7' : 'h-7 min-w-[72px] pl-3.5 pr-9'
          }`}
        >
          <span
            className={`font-bold tabular-nums leading-none text-[#1e1913] ${
              isSm ? 'text-xs' : 'text-[15px]'
            }`}
          >
            {balance}
          </span>
        </div>

        {/* Gold "M" Coin with green "+" badge */}
        <div
          className={`absolute -right-1 top-1/2 -translate-y-1/2 rounded-full bg-gradient-to-br from-[#fde047] via-[#eab308] to-[#b45309] border-[1.5px] border-[#92400e] shadow-sm flex items-center justify-center ring-1 ring-inset ring-[#fef08a]/80 ${
            isSm ? 'w-6 h-6' : 'w-8 h-8'
          } ${onClick ? 'group-hover:scale-105 transition-transform' : ''}`}
          aria-hidden="true"
        >
          <span
            className={`font-display font-extrabold leading-none text-[#854d0e] drop-shadow-[0_1px_0_rgba(254,240,138,0.85)] ${
              isSm ? 'text-[11px]' : 'text-[15px]'
            }`}
          >
            M
          </span>

          <span
            className={`absolute -bottom-0.5 -right-0.5 rounded-full bg-[#22c55e] border-[1.5px] border-white flex items-center justify-center shadow-xs ${
              isSm ? 'w-3 h-3' : 'w-3.5 h-3.5'
            }`}
          >
            <Plus className={`${isSm ? 'w-2 h-2' : 'w-2.5 h-2.5'} text-white stroke-[3]`} />
          </span>
        </div>
      </div>
    </Wrapper>
  );
}
