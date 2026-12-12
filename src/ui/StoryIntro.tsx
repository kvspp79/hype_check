import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, FileSpreadsheet, Search, ShieldAlert, Sparkles, X } from 'lucide-react';
import { LensMascot } from './Brand.tsx';

interface StoryIntroProps {
  onClose: () => void;
  reduceMotion: boolean;
}

const PANELS = [
  {
    num: '01',
    sfx: 'HYPE!',
    title: 'Hype is everywhere',
    body: 'Social feeds and newsletters are packed with bold investing claims—"guaranteed returns," "secret moving averages," and "risk-free mixes"—rarely backed by honest tests.',
    icon: ShieldAlert,
    accent: 'var(--hc-coral)',
    mood: 'failed' as const,
  },
  {
    num: '02',
    sfx: 'PASTE!',
    title: 'Paste a claim',
    body: 'Drop any investing rule into Hype Check. We translate it into a transparent rule you can inspect and edit—or flag right away if it cannot be tested honestly.',
    icon: Search,
    accent: 'var(--hc-violet)',
    mood: 'scanning' as const,
  },
  {
    num: '03',
    sfx: 'TEST!',
    title: 'We test it on real history',
    body: 'Our deterministic engine runs the rule on real daily ETF closes (2005–2025) with zero look-ahead, trading costs included, and 70+ rolling 5-year start dates.',
    icon: Sparkles,
    accent: 'var(--hc-mint)',
    mood: 'idle' as const,
  },
  {
    num: '04',
    sfx: 'VERDICT!',
    title: 'Verdict & risks',
    body: 'Get a clear verdict against three simple baselines, tax-drag and cost sensitivity, and multilingual red-flag checks.',
    icon: CheckCircle2,
    accent: 'var(--hc-amber)',
    mood: 'held_up' as const,
  },
  {
    num: '05',
    sfx: 'BATCH!',
    title: 'For reviewers: screen hundreds at once',
    body: 'Consumer-protection teams and educators can switch to Reviewer Mode, upload a CSV of claims, sort by red flags or verdict, inspect audit trails, and export CSVs.',
    icon: FileSpreadsheet,
    accent: 'var(--hc-mint)',
    mood: 'idle' as const,
  },
];

export const StoryIntro: React.FC<StoryIntroProps> = ({ onClose, reduceMotion }) => {
  const [step, setStep] = useState(0);
  const current = PANELS[step];
  const Icon = current.icon;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && step < PANELS.length - 1) setStep((s) => s + 1);
      if (e.key === 'ArrowLeft' && step > 0) setStep((s) => s - 1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [step, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="story-intro-title"
    >
      <div
        className={`relative w-full max-w-2xl comic-panel rounded-2xl p-6 sm:p-8 bg-halftone ${
          reduceMotion ? '' : 'animate-panel-drop'
        }`}
      >
        <div className="flex items-center justify-between gap-4 mb-5">
          <div className="flex items-center gap-2">
            <span className="font-mono-num text-xs font-semibold px-2.5 py-1 rounded bg-[var(--hc-surface-2)] border border-[var(--hc-border)] text-[var(--hc-muted)]">
              PANEL {current.num} / 05
            </span>
            <span
              className="font-manga text-xl tracking-wider"
              style={{ color: current.accent }}
            >
              {current.sfx}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-[var(--hc-border)] text-[var(--hc-muted)] hover:text-[var(--hc-text)] hover:bg-[var(--hc-surface-2)] cursor-pointer"
          >
            Skip intro
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr] gap-5 items-center py-3">
          <div className="flex flex-col items-center justify-center p-4 rounded-xl bg-[var(--hc-surface-2)] border border-[var(--hc-border)]">
            <LensMascot mood={current.mood} size={82} />
          </div>
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2">
              <Icon className="w-5 h-5" style={{ color: current.accent }} aria-hidden="true" />
              <h2 id="story-intro-title" className="font-display text-2xl sm:text-3xl text-[var(--hc-text)]">
                {current.title}
              </h2>
            </div>
            <p className="text-sm sm:text-base text-[var(--hc-muted)] leading-relaxed">
              {current.body}
            </p>
          </div>
        </div>

        {/* Progress strip */}
        <div className="flex items-center gap-2 mt-6 mb-5" aria-label="Story progress">
          {PANELS.map((p, i) => (
            <button
              key={p.num}
              type="button"
              onClick={() => setStep(i)}
              aria-label={`Go to panel ${i + 1}: ${p.title}`}
              className={`h-2 flex-1 rounded-full transition-colors cursor-pointer ${
                i === step
                  ? 'bg-[var(--hc-mint)]'
                  : i < step
                    ? 'bg-[var(--hc-violet)]'
                    : 'bg-[var(--hc-border)]'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium border border-[var(--hc-border)] text-[var(--hc-text)] disabled:opacity-40 hover:bg-[var(--hc-surface-2)] cursor-pointer disabled:cursor-not-allowed"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back
          </button>

          {step < PANELS.length - 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg text-sm font-semibold bg-[var(--hc-mint)] text-[#0B0F1A] hover:opacity-90 cursor-pointer"
            >
              Next panel
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg text-sm font-semibold bg-[var(--hc-mint)] text-[#0B0F1A] hover:opacity-90 cursor-pointer"
            >
              Start checking claims
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
