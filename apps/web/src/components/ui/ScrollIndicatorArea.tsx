"use client";

import React, { useEffect, useRef, useState, useCallback } from 'react';

interface ScrollIndicatorAreaProps {
  children: React.ReactNode;
  direction?: 'vertical' | 'horizontal' | 'both';
  className?: string;
  contentClassName?: string;
  /** Tailwind surface color matching the parent background for seamless edge fades (optional) */
  fadeFromClass?: string;
}

/**
 * Wraps a scrollable container and shows subtle, semi-transparent scroll cues
 * (soft edge gradients + faint chevrons) ONLY when additional content exists
 * off-screen vertically or horizontally.
 * Uses flexbox (`flex flex-col` + `flex-1 min-h-0`) so it works seamlessly
 * inside both fixed-height and `max-h-[...]` flex modal containers without overflow.
 */
export function ScrollIndicatorArea({
  children,
  direction = 'vertical',
  className = '',
  contentClassName = '',
  fadeFromClass = 'from-[#0A0D14]/85',
}: ScrollIndicatorAreaProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollUp, setCanScrollUp] = useState(false);
  const [canScrollDown, setCanScrollDown] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const checkScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;

    const threshold = 4;
    if (direction === 'vertical' || direction === 'both') {
      setCanScrollUp(el.scrollTop > threshold);
      setCanScrollDown(el.scrollTop + el.clientHeight < el.scrollHeight - threshold);
    }
    if (direction === 'horizontal' || direction === 'both') {
      setCanScrollLeft(el.scrollLeft > threshold);
      setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - threshold);
    }
  }, [direction]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    checkScroll();
    const raf = requestAnimationFrame(checkScroll);

    const resizeObserver = new ResizeObserver(checkScroll);
    resizeObserver.observe(el);
    if (el.firstElementChild) {
      resizeObserver.observe(el.firstElementChild);
    }

    const mutationObserver = new MutationObserver(checkScroll);
    mutationObserver.observe(el, { childList: true, subtree: true });

    window.addEventListener('resize', checkScroll);

    return () => {
      cancelAnimationFrame(raf);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener('resize', checkScroll);
    };
  }, [checkScroll]);

  const overflowClasses =
    direction === 'horizontal'
      ? 'overflow-x-auto overflow-y-hidden'
      : direction === 'both'
      ? 'overflow-auto'
      : 'overflow-y-auto overflow-x-hidden';

  const outerLayout =
    direction === 'horizontal'
      ? 'relative min-w-0 overflow-hidden'
      : 'relative min-h-0 min-w-0 flex flex-col overflow-hidden';

  const innerLayout =
    direction === 'horizontal'
      ? 'w-full'
      : 'flex-1 min-h-0 w-full';

  return (
    <div className={`${outerLayout} ${className}`}>
      <div
        ref={scrollRef}
        onScroll={checkScroll}
        className={`${innerLayout} ${overflowClasses} custom-scrollbar ${contentClassName}`}
      >
        {children}
      </div>

      {/* Top subtle scroll indicator */}
      {(direction === 'vertical' || direction === 'both') && canScrollUp && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 top-0 h-7 bg-gradient-to-b ${fadeFromClass} to-transparent flex items-start justify-center pt-1 z-20 transition-opacity duration-200`}
        >
          <span className="w-5 h-3 rounded-full bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-white/35">
            <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 15l7-7 7 7" />
            </svg>
          </span>
        </div>
      )}

      {/* Bottom subtle scroll indicator */}
      {(direction === 'vertical' || direction === 'both') && canScrollDown && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 bottom-0 h-7 bg-gradient-to-t ${fadeFromClass} to-transparent flex items-end justify-center pb-1 z-20 transition-opacity duration-200`}
        >
          <span className="w-5 h-3 rounded-full bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-white/35">
            <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </span>
        </div>
      )}

      {/* Left subtle scroll indicator */}
      {(direction === 'horizontal' || direction === 'both') && canScrollLeft && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 left-0 w-7 bg-gradient-to-r ${fadeFromClass} to-transparent flex items-center justify-start pl-1 z-20 transition-opacity duration-200`}
        >
          <span className="w-3.5 h-5 rounded-full bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-white/35">
            <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
          </span>
        </div>
      )}

      {/* Right subtle scroll indicator */}
      {(direction === 'horizontal' || direction === 'both') && canScrollRight && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l ${fadeFromClass} to-transparent flex items-center justify-end pr-1 z-20 transition-opacity duration-200`}
        >
          <span className="w-3.5 h-5 rounded-full bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-white/35">
            <svg className="w-2.5 h-2.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </span>
        </div>
      )}
    </div>
  );
}
