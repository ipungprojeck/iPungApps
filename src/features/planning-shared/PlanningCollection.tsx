import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface PlanningCollectionProps {
  children: ReactNode;
  className?: string;
  label?: string;
}

export function PlanningCollection({ children, className, label }: PlanningCollectionProps) {
  return (
    <section className={cn('min-w-0', className)} aria-label={label}>
      <AnimatePresence initial={false}>{children}</AnimatePresence>
    </section>
  );
}

interface PlanningItemProps {
  children: ReactNode;
  itemKey: string;
  className?: string;
  index?: number;
}

export function PlanningItem({ children, itemKey, className, index = 0 }: PlanningItemProps) {
  const reduceMotion = useReducedMotion();

  return (
    <motion.div
      layout={!reduceMotion}
      key={itemKey}
      initial={reduceMotion ? false : { opacity: 0, y: 14, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.985 }}
      transition={{
        duration: reduceMotion ? 0 : 0.28,
        delay: reduceMotion ? 0 : Math.min(index * 0.035, 0.18),
        ease: [0.22, 1, 0.36, 1],
      }}
      className={cn('min-w-0', className)}
    >
      {children}
    </motion.div>
  );
}
