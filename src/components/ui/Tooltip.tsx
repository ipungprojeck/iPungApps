import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  cloneElement,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEventHandler,
  type MouseEventHandler,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

export interface TooltipProps {
  content: ReactNode;
  children: ReactElement;
  side?: 'top' | 'bottom' | 'left' | 'right';
  className?: string;
}

interface TooltipChildProps {
  'aria-describedby'?: string;
  onMouseEnter?: MouseEventHandler<HTMLElement>;
  onMouseLeave?: MouseEventHandler<HTMLElement>;
  onFocus?: FocusEventHandler<HTMLElement>;
  onBlur?: FocusEventHandler<HTMLElement>;
}

interface TooltipPosition {
  x: number;
  y: number;
  ready: boolean;
}

const arrowClasses: Record<NonNullable<TooltipProps['side']>, string> = {
  top: 'bottom-[-4px] left-1/2 -translate-x-1/2',
  bottom: 'top-[-4px] left-1/2 -translate-x-1/2',
  left: 'right-[-4px] top-1/2 -translate-y-1/2',
  right: 'left-[-4px] top-1/2 -translate-y-1/2',
};

const motionOffsets: Record<NonNullable<TooltipProps['side']>, { x: number; y: number }> = {
  top: { x: 0, y: 4 },
  bottom: { x: 0, y: -4 },
  left: { x: 4, y: 0 },
  right: { x: -4, y: 0 },
};

export function Tooltip({ content, children, side = 'top', className }: TooltipProps) {
  const tooltipId = useId();
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [position, setPosition] = useState<TooltipPosition>({ x: 0, y: 0, ready: false });
  const visible = (hovered || focused) && !dismissed;
  const childProps = children.props as TooltipChildProps;

  const handleMouseEnter: MouseEventHandler<HTMLElement> = (event) => {
    childProps.onMouseEnter?.(event);
    if (!event.defaultPrevented) {
      setAnchor(event.currentTarget);
      setHovered(true);
      setDismissed(false);
    }
  };

  const handleMouseLeave: MouseEventHandler<HTMLElement> = (event) => {
    childProps.onMouseLeave?.(event);
    if (!event.defaultPrevented) setHovered(false);
  };

  const handleFocus: FocusEventHandler<HTMLElement> = (event) => {
    childProps.onFocus?.(event);
    if (!event.defaultPrevented) {
      setAnchor(event.currentTarget);
      setFocused(true);
      setDismissed(false);
    }
  };

  const handleBlur: FocusEventHandler<HTMLElement> = (event) => {
    childProps.onBlur?.(event);
    if (!event.defaultPrevented) setFocused(false);
  };

  useEffect(() => {
    if (!visible) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDismissed(true);
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [visible]);

  useLayoutEffect(() => {
    if (!visible || !anchor) return;

    const tooltip = tooltipRef.current;
    if (!tooltip) return;

    const updatePosition = () => {
      const anchorRect = anchor.getBoundingClientRect();
      const tooltipRect = tooltip.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
      const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
      const margin = 8;
      const gap = 10;
      const anchorCenterX = anchorRect.left + anchorRect.width / 2;
      const anchorCenterY = anchorRect.top + anchorRect.height / 2;
      let x = anchorCenterX - tooltipRect.width / 2;
      let y = anchorCenterY - tooltipRect.height / 2;

      if (side === 'top') y = anchorRect.top - tooltipRect.height - gap;
      if (side === 'bottom') y = anchorRect.bottom + gap;
      if (side === 'left') x = anchorRect.left - tooltipRect.width - gap;
      if (side === 'right') x = anchorRect.right + gap;

      x = Math.min(
        Math.max(margin, x),
        Math.max(margin, viewportWidth - tooltipRect.width - margin),
      );
      y = Math.min(
        Math.max(margin, y),
        Math.max(margin, viewportHeight - tooltipRect.height - margin),
      );

      setPosition((previous) => {
        if (previous.ready && Math.abs(previous.x - x) < 0.5 && Math.abs(previous.y - y) < 0.5) {
          return previous;
        }

        return { x, y, ready: true };
      });
    };

    updatePosition();

    const resizeObserver =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updatePosition);
    resizeObserver?.observe(anchor);
    resizeObserver?.observe(tooltip);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [anchor, side, visible]);

  const describedBy = visible
    ? [childProps['aria-describedby'], tooltipId].filter(Boolean).join(' ')
    : childProps['aria-describedby'];
  const offset = motionOffsets[side];

  const child = cloneElement(children, {
    'aria-describedby': describedBy,
    onMouseEnter: handleMouseEnter,
    onMouseLeave: handleMouseLeave,
    onFocus: handleFocus,
    onBlur: handleBlur,
  });

  if (typeof document === 'undefined') return child;

  return (
    <>
      {child}
      {createPortal(
        <MotionConfig reducedMotion="user">
          <AnimatePresence>
            {visible && (
              <motion.div
                key="tooltip"
                ref={tooltipRef}
                id={tooltipId}
                role="tooltip"
                className={cn(
                  'pointer-events-none fixed z-[120] break-words rounded-xl border border-line bg-surface-inverse px-3 py-2 text-xs font-medium leading-relaxed text-content-inverse shadow-elevated motion-reduce:transform-none motion-reduce:transition-none',
                  className,
                )}
                style={{
                  left: position.x,
                  top: position.y,
                  maxWidth: 'min(16rem, calc(100vw - 1rem))',
                  visibility: position.ready ? 'visible' : 'hidden',
                }}
                initial={{ opacity: 0, scale: 0.96, ...offset }}
                animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, ...offset }}
                transition={{ duration: 0.15, ease: 'easeOut' }}
              >
                {content}
                <span
                  className={cn(
                    'absolute h-2 w-2 rotate-45 bg-surface-inverse',
                    arrowClasses[side],
                  )}
                  aria-hidden="true"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </MotionConfig>,
        document.body,
      )}
    </>
  );
}
