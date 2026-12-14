import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/**
 * Keyboard support for a modal dialog: moves focus inside when it opens, keeps
 * Tab/Shift+Tab cycling within it, closes on Escape, and returns focus to the
 * element that opened it when it unmounts. Attach the returned ref to the
 * dialog's card (the element that contains the focusable controls).
 */
export function useFocusTrap<T extends HTMLElement = HTMLDivElement>(onClose: () => void, active = true): RefObject<T> {
  const ref = useRef<T>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!active) return;
    const node = ref.current;
    const returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    // Initial focus: the first control that is not the close button, else the card itself.
    const focusTimer = setTimeout(() => {
      if (!node || node.contains(document.activeElement)) return;
      const focusable = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE));
      const preferred = focusable.find(el => !/close/i.test(el.getAttribute('aria-label') || '')) ?? focusable[0];
      if (preferred) preferred.focus();
      else {
        node.setAttribute('tabindex', '-1');
        node.focus();
      }
    }, 30);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab' || !node) return;
      const focusable = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusable.length === 0) {
        e.preventDefault();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const inside = node.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener('keydown', onKey);
      if (returnTo?.isConnected) returnTo.focus();
    };
  }, [active]);

  return ref;
}
