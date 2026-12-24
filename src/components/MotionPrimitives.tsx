import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * Keeps an overlay mounted during its exit animation so closing feels smooth
 * instead of abruptly disappearing from the DOM.
 */
export function usePresence(open: boolean, exitDurationMs = 190): {
  mounted: boolean;
  state: 'open' | 'closed';
} {
  const [mounted, setMounted] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    const timer = window.setTimeout(() => setMounted(false), exitDurationMs);
    return () => window.clearTimeout(timer);
  }, [open, exitDurationMs]);

  return {
    mounted: open || mounted,
    state: open ? 'open' : 'closed',
  };
}

interface AnimatedModalProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
  panelClassName?: string;
}

export const AnimatedModal: React.FC<AnimatedModalProps> = ({
  open,
  onClose,
  children,
  maxWidthClass = 'max-w-2xl',
  panelClassName = '',
}) => {
  const { mounted, state } = usePresence(open, 190);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-state={state}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="erp-backdrop fixed inset-0 z-[100] bg-slate-900/45 backdrop-blur-[3px] flex items-center justify-center p-4"
    >
      <div
        data-state={state}
        className={`erp-modal-panel bg-white rounded-2xl shadow-2xl w-full ${maxWidthClass} overflow-hidden ${panelClassName}`}
      >
        {children}
      </div>
    </div>,
    document.body
  );
};

interface AnimatedDrawerProps {
  open: boolean;
  onClose: () => void;
  side?: 'left' | 'right';
  widthClass?: string;
  children: React.ReactNode;
}

export const AnimatedDrawer: React.FC<AnimatedDrawerProps> = ({
  open,
  onClose,
  side = 'right',
  widthClass = 'max-w-md',
  children,
}) => {
  const { mounted, state } = usePresence(open, 210);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!mounted || typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-state={state}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={`erp-backdrop fixed inset-0 z-[100] bg-slate-900/35 backdrop-blur-[2px] flex ${
        side === 'right' ? 'justify-end' : 'justify-start'
      }`}
    >
      <div
        data-state={state}
        data-side={side}
        className={`erp-drawer-panel w-full ${widthClass} h-full shadow-2xl flex flex-col`}
      >
        {children}
      </div>
    </div>,
    document.body
  );
};

interface AnimatedPopoverProps {
  open: boolean;
  onClose: () => void;
  className?: string;
  children: React.ReactNode;
}

export const AnimatedPopover: React.FC<AnimatedPopoverProps> = ({
  open,
  onClose,
  className = '',
  children,
}) => {
  const { mounted, state } = usePresence(open, 150);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!mounted) return null;

  return (
    <>
      {open && <div className="fixed inset-0 z-40" onClick={onClose} />}
      <div
        data-state={state}
        className={`erp-popover erp-popover-panel absolute right-0 z-50 ${className}`}
      >
        {children}
      </div>
    </>
  );
};
