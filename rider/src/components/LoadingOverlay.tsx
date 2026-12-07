import React from 'react';

interface LoadingOverlayProps {
  isOpen: boolean;
  message?: string;
  /** z-index layer - use higher than modals (modal is z-50) */
  zIndex?: number;
}

export const LoadingOverlay: React.FC<LoadingOverlayProps> = ({
  isOpen,
  message = 'Please wait...',
  zIndex = 50,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-zinc-950/80 backdrop-blur-sm flex flex-col items-center justify-center gap-4"
      style={{ zIndex }}
    >
      <div className="w-12 h-12 border-[3px] border-[#49E619]/25 border-t-[#49E619] rounded-full animate-spin" />
      <p className="text-sm font-semibold text-zinc-300">{message}</p>
    </div>
  );
};
