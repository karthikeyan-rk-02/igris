import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ModelOption, PublicModelId } from '../types/chat.ts';

interface ModelSelectorProps {
  models: ModelOption[];
  selectedModel: PublicModelId;
  onSelect: (modelId: PublicModelId) => void;
  disabled?: boolean;
}

export function ModelSelector({
  models,
  selectedModel,
  onSelect,
  disabled = false,
}: ModelSelectorProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const active = models.find((m) => m.id === selectedModel) ?? models[0];

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!active) return null;

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Select model. Current model: ${active.name}`}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-[14px] font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
      >
        <span className="max-w-[160px] truncate">{active.name}</span>
        <ChevronDown
          className={`h-4 w-4 text-[var(--text-secondary)] transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="IGRIS models"
          className="absolute left-0 top-full z-40 mt-2 w-[290px] sm:w-[320px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-1.5 shadow-xl shadow-black/40 animate-igris-fade-up"
        >
          <div className="px-3 py-1.5 text-[11px] font-medium text-[var(--text-muted)]">
            Select mode
          </div>
          {models.map((model) => {
            const isSelected = model.id === active.id;
            return (
              <button
                key={model.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onSelect(model.id);
                  setOpen(false);
                }}
                className={`flex w-full items-start justify-between gap-3 rounded-lg px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer ${
                  isSelected
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                    : 'text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                    {model.name}
                  </div>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--text-secondary)]">
                    {model.description}
                  </p>
                </div>
                {isSelected && (
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#3B82F6]" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
