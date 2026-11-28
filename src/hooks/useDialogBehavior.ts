import { useEffect, useRef, type RefObject } from 'react';

export interface UseDialogBehaviorOptions {
  open: boolean;
  onClose: () => void;
  panelRef: RefObject<HTMLElement>;
  initialFocusRef?: RefObject<HTMLElement> | undefined;
}

interface DialogEntry {
  id: symbol;
  panelRef: RefObject<HTMLElement>;
}

const dialogStack: DialogEntry[] = [];
const focusableSelector = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'iframe',
  'object',
  'embed',
  '[contenteditable="true"]:not([contenteditable="false"])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

let scrollLockCount = 0;
let previousBodyOverflow = '';
let previousBodyPaddingRight = '';

function lockBodyScroll() {
  if (scrollLockCount === 0) {
    const body = document.body;
    const computedPadding = Number.parseFloat(window.getComputedStyle(body).paddingRight);
    const currentPadding = Number.isFinite(computedPadding) ? computedPadding : 0;
    const scrollbarWidth = Math.max(0, window.innerWidth - document.documentElement.clientWidth);

    previousBodyOverflow = body.style.overflow;
    previousBodyPaddingRight = body.style.paddingRight;
    body.style.overflow = 'hidden';

    if (scrollbarWidth > 0) {
      body.style.paddingRight = `${currentPadding + scrollbarWidth}px`;
    }
  }

  scrollLockCount += 1;
}

function unlockBodyScroll() {
  if (scrollLockCount === 0) return;

  scrollLockCount -= 1;
  if (scrollLockCount > 0) return;

  document.body.style.overflow = previousBodyOverflow;
  document.body.style.paddingRight = previousBodyPaddingRight;
}

function isAvailable(element: HTMLElement | null): element is HTMLElement {
  return Boolean(
    element &&
    element.isConnected &&
    !element.matches(':disabled') &&
    element.getClientRects().length > 0 &&
    !element.closest('[hidden], [inert], [aria-hidden="true"]'),
  );
}

function getFocusableElements(panel: HTMLElement) {
  return Array.from(panel.querySelectorAll<HTMLElement>(focusableSelector))
    .filter((element) => element.tabIndex >= 0 && isAvailable(element))
    .sort((first, second) => {
      const firstTabIndex = first.tabIndex;
      const secondTabIndex = second.tabIndex;

      if (firstTabIndex > 0 && secondTabIndex <= 0) return -1;
      if (secondTabIndex > 0 && firstTabIndex <= 0) return 1;
      return 0;
    });
}

function focusElement(element: HTMLElement) {
  element.focus({ preventScroll: true });
}

function isTopmostEntry(entry: DialogEntry) {
  const panel = entry.panelRef.current;
  if (!panel?.isConnected) return false;

  return dialogStack.every((otherEntry) => {
    if (otherEntry === entry) return true;

    const otherPanel = otherEntry.panelRef.current;
    if (!otherPanel?.isConnected) return true;

    return (panel.compareDocumentPosition(otherPanel) & Node.DOCUMENT_POSITION_FOLLOWING) === 0;
  });
}

function getInitialFocus(panel: HTMLElement, initialFocusRef?: RefObject<HTMLElement>) {
  const suppliedElement = initialFocusRef?.current;
  if (suppliedElement && panel.contains(suppliedElement) && isAvailable(suppliedElement)) {
    return suppliedElement;
  }

  const closeButton = panel.querySelector<HTMLElement>('[data-dialog-close]');
  if (isAvailable(closeButton)) return closeButton;

  return getFocusableElements(panel)[0] ?? panel;
}

export function useDialogBehavior({
  open,
  onClose,
  panelRef,
  initialFocusRef,
}: UseDialogBehaviorOptions) {
  const onCloseRef = useRef(onClose);
  const initialFocusRefRef = useRef(initialFocusRef);

  useEffect(() => {
    onCloseRef.current = onClose;
    initialFocusRefRef.current = initialFocusRef;
  }, [initialFocusRef, onClose]);

  useEffect(() => {
    if (!open) return;

    const panel = panelRef.current;
    if (!panel) return;

    const entry: DialogEntry = { id: Symbol('dialog'), panelRef };
    const previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const isTopmost = () => isTopmostEntry(entry);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isTopmost()) return;

      if (event.key === 'Escape') {
        if (event.defaultPrevented) return;
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab') return;

      const currentPanel = panelRef.current;
      if (!currentPanel) return;

      const focusableElements = getFocusableElements(currentPanel);
      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];
      const activeElement = document.activeElement;

      if (!firstElement || !lastElement) {
        event.preventDefault();
        focusElement(currentPanel);
        return;
      }

      if (!(activeElement instanceof HTMLElement) || !currentPanel.contains(activeElement)) {
        event.preventDefault();
        focusElement(event.shiftKey ? lastElement : firstElement);
        return;
      }

      const activeIndex = focusableElements.indexOf(activeElement);
      if (activeIndex === -1) {
        event.preventDefault();
        focusElement(event.shiftKey ? lastElement : firstElement);
        return;
      }

      if (event.shiftKey && activeElement === firstElement) {
        event.preventDefault();
        focusElement(lastElement);
      } else if (!event.shiftKey && activeElement === lastElement) {
        event.preventDefault();
        focusElement(firstElement);
      }
    };

    const handleFocusIn = (event: FocusEvent) => {
      if (!isTopmost()) return;

      const currentPanel = panelRef.current;
      if (!currentPanel) return;

      if (event.target instanceof Node && currentPanel.contains(event.target)) return;

      focusElement(getInitialFocus(currentPanel, initialFocusRefRef.current));
    };

    dialogStack.push(entry);
    lockBodyScroll();
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('focusin', handleFocusIn, true);
    focusElement(getInitialFocus(panel, initialFocusRefRef.current));

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('focusin', handleFocusIn, true);

      const shouldRestoreFocus = isTopmost();
      const index = dialogStack.indexOf(entry);
      if (index >= 0) dialogStack.splice(index, 1);

      unlockBodyScroll();

      if (shouldRestoreFocus && previousFocus !== document.body && previousFocus?.isConnected) {
        focusElement(previousFocus);
      }
    };
  }, [open, panelRef]);
}
