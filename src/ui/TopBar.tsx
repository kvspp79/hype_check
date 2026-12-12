import React, { useState } from 'react';
import {
  AlertTriangle,
  Moon,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from 'lucide-react';
import { HypeCheckLogo } from './Brand.tsx';

export type PageRoute = 'home' | 'result' | 'reviewer';

interface TopBarProps {
  route: PageRoute;
  onNavigate: (r: PageRoute) => void;
  darkMode: boolean;
  onToggleDark: () => void;
  reduceMotion: boolean;
  onToggleReduceMotion: () => void;
  largeText: boolean;
  onToggleLargeText: () => void;
  useSynthetic: boolean;
  onToggleSynthetic: () => void;
  syntheticAvailable: boolean;
  onOpenStory: () => void;
}

const NAV_LINKS: Array<{ id: PageRoute; label: string }> = [
  { id: 'home', label: 'Client' },
  { id: 'reviewer', label: 'Reviewer' },
];

export const TopBar: React.FC<TopBarProps> = ({
  route,
  onNavigate,
  darkMode,
  onToggleDark,
  reduceMotion,
  onToggleReduceMotion,
  largeText,
  onToggleLargeText,
  useSynthetic,
  onToggleSynthetic,
  syntheticAvailable,
  onOpenStory,
}) => {
  const [prefsOpen, setPrefsOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--hc-border)] bg-[var(--hc-bg)]/95">
      {useSynthetic && (
        <div
          role="alert"
          className="w-full bg-[#B91C1C] text-white px-4 py-2 text-center text-xs sm:text-sm font-bold tracking-wide flex items-center justify-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>SYNTHETIC DATA - NOT REAL — UI testing mode only. Switch back to real data in settings.</span>
          <button
            type="button"
            onClick={onToggleSynthetic}
            className="ml-2 underline font-semibold hover:opacity-90 cursor-pointer"
          >
            Use Real Data
          </button>
        </div>
      )}

      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        {/* Left: Clean Hype Check Brand */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="cursor-pointer rounded-lg focus-visible:outline-2"
            aria-label="Hype Check Home"
          >
            <HypeCheckLogo compact />
          </button>
        </div>

        {/* Center: Clean Navigation */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1">
          {NAV_LINKS.map((item) => {
            const active =
              route === item.id || (item.id === 'home' && route === 'result');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[var(--hc-surface-2)] text-[var(--hc-mint)] border border-[var(--hc-border)]'
                    : 'text-[var(--hc-muted)] hover:text-[var(--hc-text)] hover:bg-[var(--hc-surface)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Right: Theme + Settings Popover */}
        <div className="flex items-center gap-2 shrink-0 relative">
          <button
            type="button"
            onClick={onToggleDark}
            aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            title={darkMode ? 'Light theme' : 'Dark theme'}
            className="p-2 rounded-lg border border-[var(--hc-border)] bg-[var(--hc-surface)] text-[var(--hc-text)] hover:bg-[var(--hc-surface-2)] cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setPrefsOpen((v) => !v)}
            aria-expanded={prefsOpen}
            aria-label="Accessibility and display preferences"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[var(--hc-border)] bg-[var(--hc-surface)] text-xs sm:text-sm font-medium text-[var(--hc-text)] hover:bg-[var(--hc-surface-2)] cursor-pointer whitespace-nowrap"
          >
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Settings</span>
          </button>

          {prefsOpen && (
            <div
              role="dialog"
              aria-label="Display and accessibility settings"
              className="absolute right-0 top-12 w-72 comic-panel rounded-xl p-4 space-y-3 z-50"
            >
              <div className="flex items-center justify-between border-b border-[var(--hc-border)] pb-2">
                <span className="font-display text-sm">Display & Accessibility</span>
                <button
                  type="button"
                  onClick={() => setPrefsOpen(false)}
                  className="text-xs text-[var(--hc-muted)] hover:text-[var(--hc-text)] cursor-pointer"
                >
                  Close
                </button>
              </div>

              <label className="flex items-center justify-between gap-2 text-sm cursor-pointer">
                <span>Reduce motion</span>
                <input
                  type="checkbox"
                  checked={reduceMotion}
                  onChange={onToggleReduceMotion}
                  className="h-4 w-4 accent-[var(--hc-mint)]"
                />
              </label>

              <label className="flex items-center justify-between gap-2 text-sm cursor-pointer">
                <span>Larger text</span>
                <input
                  type="checkbox"
                  checked={largeText}
                  onChange={onToggleLargeText}
                  className="h-4 w-4 accent-[var(--hc-mint)]"
                />
              </label>

              {syntheticAvailable && (
                <label className="flex items-center justify-between gap-2 text-sm cursor-pointer pt-2 border-t border-[var(--hc-border)]">
                  <div>
                    <span className="block">Synthetic test data</span>
                    <span className="block text-[11px] text-[var(--hc-coral)]">
                      UI test only (red banner)
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={useSynthetic}
                    onChange={onToggleSynthetic}
                    className="h-4 w-4 accent-[var(--hc-coral)]"
                  />
                </label>
              )}

              <div className="pt-2 border-t border-[var(--hc-border)]">
                <button
                  type="button"
                  onClick={() => {
                    setPrefsOpen(false);
                    onOpenStory();
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-[var(--hc-border)] hover:bg-[var(--hc-surface-2)] cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[var(--hc-mint)]" aria-hidden="true" />
                  Replay 5-Panel Story Intro
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Compact mobile nav */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden flex items-center gap-1 overflow-x-auto px-4 pb-2 border-t border-[var(--hc-border)]/50 pt-1.5"
      >
        {NAV_LINKS.map((item) => {
          const active = route === item.id || (item.id === 'home' && route === 'result');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`px-3 py-1 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[var(--hc-surface-2)] text-[var(--hc-mint)] border border-[var(--hc-border)]'
                  : 'text-[var(--hc-muted)]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
