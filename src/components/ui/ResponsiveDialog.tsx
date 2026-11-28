import type { ReactNode } from 'react';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { Dialog } from './Dialog';
import { Drawer } from './Drawer';

export interface ResponsiveDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}

/** Dialog on desktop, bottom sheet on mobile. */
export function ResponsiveDialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'sm',
}: ResponsiveDialogProps) {
  const isDesktop = useMediaQuery('(min-width: 768px)');

  if (isDesktop) {
    return (
      <Dialog
        open={open}
        onClose={onClose}
        title={title}
        {...(description !== undefined ? { description } : {})}
        size={size}
        footer={footer}
      >
        {children}
      </Dialog>
    );
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      side="bottom"
      title={title}
      {...(description !== undefined ? { description } : {})}
      footer={footer}
    >
      {children}
    </Drawer>
  );
}
