import { BookOpen, Code2, Lightbulb, PenTool } from 'lucide-react';
import { useState } from 'react';
import type { SuggestionItem } from '../types/chat.ts';
import { IGRIS_BG_SRC, IGRIS_HERO_SRC } from './BrandMark.tsx';

const SUGGESTIONS: SuggestionItem[] = [
  {
    id: 'explain',
    category: 'explain',
    title: 'Explain something',
    description: 'Break down quantum entanglement with a clear everyday analogy.',
    prompt: 'Explain quantum entanglement in plain language using a memorable everyday analogy.',
  },
  {
    id: 'write',
    category: 'write',
    title: 'Write something',
    description: 'Draft a crisp executive summary for a product launch memo.',
    prompt:
      'Write a concise, persuasive executive summary for launching a new developer productivity web app.',
  },
  {
    id: 'solve',
    category: 'solve',
    title: 'Solve a problem',
    description: 'Plan a realistic 4-week study roadmap for mastering system design.',
    prompt:
      'Create a structured 4-week study roadmap to master backend system design, with weekly milestones and practice exercises.',
  },
  {
    id: 'code',
    category: 'code',
    title: 'Generate code',
    description: 'Build a reusable TypeScript debounce hook with cleanup and tests.',
    prompt:
      'Write a clean, type-safe React useDebounce hook in TypeScript with proper cleanup and a short usage example.',
  },
];

function SuggestionIcon({ category }: { category: SuggestionItem['category'] }) {
  const cls = 'h-4 w-4 text-[#60A5FA]';
  switch (category) {
    case 'explain':
      return <BookOpen className={cls} aria-hidden="true" />;
    case 'write':
      return <PenTool className={cls} aria-hidden="true" />;
    case 'solve':
      return <Lightbulb className={cls} aria-hidden="true" />;
    case 'code':
      return <Code2 className={cls} aria-hidden="true" />;
  }
}

interface WelcomeScreenProps {
  onSelectSuggestion: (prompt: string) => void;
  isConfigured: boolean;
}

export function WelcomeScreen({ onSelectSuggestion, isConfigured }: WelcomeScreenProps) {
  const [heroFailed, setHeroFailed] = useState(false);

  return (
    <div className="relative flex min-h-full flex-col items-center justify-center px-4 py-8 sm:px-6">
      <img
        src={IGRIS_BG_SRC}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="igris-bg-mask pointer-events-none absolute inset-0 h-full w-full object-cover opacity-0 dark:opacity-45"
      />

      <div className="relative z-10 flex w-full max-w-[740px] flex-col items-center text-center animate-igris-fade-up">
        <div className="relative mb-5 flex h-44 w-40 items-center justify-center sm:h-52 sm:w-48">
          <div
            aria-hidden="true"
            className="animate-igris-aura absolute inset-4 rounded-full bg-[radial-gradient(circle,var(--shadow-glow-blue)_0%,var(--shadow-glow-crimson)_52%,transparent_76%)] blur-2xl"
          />
          {!heroFailed ? (
            <img
              src={IGRIS_HERO_SRC}
              alt="IGRIS, The Shadow Commander"
              referrerPolicy="no-referrer"
              loading="lazy"
              onError={() => setHeroFailed(true)}
              className="igris-hero-blend relative z-10 h-full w-full rounded-2xl border border-[var(--border-color)] object-cover object-top shadow-md dark:rounded-none dark:border-0 dark:shadow-none"
            />
          ) : (
            <div className="relative z-10 flex h-28 w-28 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--bg-card)]">
              <span className="font-display text-3xl font-bold text-[#DC2626]">I</span>
            </div>
          )}
        </div>

        <h1 className="font-display text-2xl font-bold tracking-[0.12em] text-[var(--text-primary)] sm:text-3xl md:text-[34px] text-balance">
          THE SHADOW COMMANDER
        </h1>

        <p className="mt-2 text-sm font-medium text-[#60A5FA] sm:text-[15px]">
          Your intelligence. Your command.
        </p>

        <p className="mt-2.5 max-w-md text-sm text-[var(--text-secondary)]">
          How may I assist you today?
        </p>

        {!isConfigured && (
          <div
            role="alert"
            className="mt-5 w-full max-w-xl rounded-xl border border-[#7F1D1D] bg-[#7F1D1D]/20 px-4 py-3 text-left text-xs leading-relaxed text-[#FCA5A5]"
          >
            <strong className="font-semibold text-[#F1F5F9]">Server configuration needed:</strong>{' '}
            Add your server API key in <strong>Settings &gt; Secrets</strong> to enable live AI
            responses.
          </div>
        )}

        <div className="mt-8 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2">
          {SUGGESTIONS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSuggestion(item.prompt)}
              className="group flex h-full flex-col items-start rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)]/90 px-4 py-3.5 text-left transition-all duration-150 hover:border-[#3B82F6]/55 hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="text-[13.5px] font-semibold text-[var(--text-primary)] group-hover:text-[#60A5FA] transition-colors">
                  {item.title}
                </span>
                <SuggestionIcon category={item.category} />
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                {item.description}
              </p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
