import React from 'react';
import {X} from 'lucide-react';

interface ControlsModalProps {
  open: boolean;
  onClose: () => void;
}

export function ControlsModal({open, onClose}: ControlsModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="controls-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-white/10 bg-[#11151B] p-6">
        <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-4">
          <h2 id="controls-modal-title" className="font-display text-lg font-semibold text-white">
            3D Exploration Controls
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close controls guide"
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 flex flex-col gap-5 text-sm">
          <div>
            <h3 className="text-xs font-semibold text-slate-300">First-Person Movement</h3>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B0E] px-3 py-2">
                <span className="text-slate-300">Walk Forward / Back</span>
                <kbd className="font-mono font-semibold text-amber-400">W / S</kbd>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B0E] px-3 py-2">
                <span className="text-slate-300">Strafe Left / Right</span>
                <kbd className="font-mono font-semibold text-amber-400">A / D</kbd>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B0E] px-3 py-2">
                <span className="text-slate-300">Sprint</span>
                <kbd className="font-mono font-semibold text-amber-400">Shift</kbd>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B0E] px-3 py-2">
                <span className="text-slate-300">Jump</span>
                <kbd className="font-mono font-semibold text-amber-400">Space</kbd>
              </div>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-slate-300">Camera Gaze</h3>
            <div className="mt-2.5 grid grid-cols-2 gap-2.5 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B0E] px-3 py-2">
                <span className="text-slate-300">Free Look</span>
                <kbd className="font-mono font-semibold text-amber-400">Drag / Dbl-Click</kbd>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-white/10 bg-[#090B0E] px-3 py-2">
                <span className="text-slate-300">Turn &amp; Pitch</span>
                <kbd className="font-mono font-semibold text-amber-400">Arrow Keys</kbd>
              </div>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-slate-300">Live Atmosphere &amp; HUD</h3>
            <p className="mt-1 text-xs text-slate-400 leading-relaxed">
              Press <span className="font-mono text-slate-200">E</span>,{' '}
              <span className="font-mono text-slate-200">Q</span>, or{' '}
              <span className="font-mono text-slate-200">R</span>—or type weather/time changes in the bottom dock—to morph sky, fog, and lighting live. Press{' '}
              <span className="font-mono text-slate-200">H</span> to hide or show the control dock.
            </p>
          </div>
        </div>

        <div className="mt-6 flex justify-end border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-amber-400"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
