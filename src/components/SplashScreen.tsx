import { BrandMark } from './BrandMark.tsx';

export function SplashScreen() {
  return (
    <div
      role="status"
      aria-label="Loading IGRIS"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#080D1A] text-[#F1F5F9]"
    >
      <div className="relative flex flex-col items-center">
        <div
          aria-hidden="true"
          className="animate-igris-aura absolute -inset-12 rounded-full bg-[radial-gradient(circle,rgba(59,130,246,0.22)_0%,rgba(220,38,38,0.12)_50%,transparent_75%)] blur-2xl"
        />
        <div className="relative z-10 flex flex-col items-center gap-4">
          <BrandMark size="lg" showWordmark={false} />
          <div className="font-display text-xl tracking-[0.28em] text-[#F1F5F9]">IGRIS</div>
          <div className="h-0.5 w-32 overflow-hidden rounded-full bg-[#162238]">
            <div className="h-full w-1/2 bg-gradient-to-r from-[#2563EB] via-[#60A5FA] to-[#DC2626] animate-igris-splash-bar" />
          </div>
        </div>
      </div>
    </div>
  );
}
