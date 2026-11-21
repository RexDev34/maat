"use client";

import { useEffect } from 'react';

/**
 * Global listener that activates scroll indicator styling only while the user is actively scrolling.
 * Works across the whole window and inside any scrollable container (modals, dropdowns, tables, sidebars).
 */
export default function ScrollIndicatorListener() {
  useEffect(() => {
    let timeoutId: NodeJS.Timeout | null = null;

    const handleScroll = (event: Event) => {
      document.body.classList.add('is-scrolling');

      const target = event.target as HTMLElement | null;
      if (target && target.classList && target !== (document as any) && target !== document.body) {
        target.classList.add('is-scrolling');
      }

      if (timeoutId) {
        clearTimeout(timeoutId);
      }

      timeoutId = setTimeout(() => {
        document.body.classList.remove('is-scrolling');
        document.querySelectorAll('.is-scrolling').forEach((el) => {
          if (el !== document.body) {
            el.classList.remove('is-scrolling');
          }
        });
      }, 1000);
    };

    window.addEventListener('scroll', handleScroll, { passive: true, capture: true });

    return () => {
      window.removeEventListener('scroll', handleScroll, { capture: true });
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, []);

  return null;
}
