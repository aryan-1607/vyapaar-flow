import { Boxes, CheckCircle2 } from 'lucide-react';

export function LoadingPage({
  title = 'Preparing your workspace',
  subtitle = 'Securing session and syncing your inventory data...',
  steps = null,
}) {
  return (
    <div
      className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-slate-50 dark:from-slate-950 via-indigo-50/50 dark:via-indigo-500/15 to-slate-100 dark:to-slate-900 px-4"
      role="status"
      aria-live="polite"
      aria-label={title}
    >
      {/* Subtle decorative glow */}
      <div className="pointer-events-none absolute -top-28 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-indigo-200/30 blur-3xl" />

      <div className="relative z-10 w-full max-w-sm rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/90 dark:bg-slate-900 p-8 text-center shadow-lg backdrop-blur-sm">
        {/* Animated Logo Ring */}
        <div className="relative mx-auto mb-5 flex h-16 w-16 items-center justify-center">
          <span className="absolute inset-0 animate-ping rounded-2xl bg-indigo-400/20" />
          <span className="absolute -inset-1 animate-spin rounded-2xl border-2 border-indigo-600/20 border-t-indigo-600 [animation-duration:1.6s]" />
          <div className="relative flex h-14 w-14 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-md">
            <Boxes className="h-7 w-7" />
          </div>
        </div>

        <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">VyaparFlow</p>
        <h1 className="mt-1.5 text-xl font-bold text-slate-900 dark:text-slate-100">{title}</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>

        {/* Indeterminate Shimmer Progress Bar */}
        <div className="mt-6 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div className="animate-loading-bar h-full w-2/5 rounded-full bg-gradient-to-r from-indigo-500 via-violet-500 to-indigo-600" />
        </div>

        {Array.isArray(steps) && steps.length > 0 && (
          <ul className="mt-5 space-y-2 text-left">
            {steps.map((step, i) => (
              <li key={i} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <CheckCircle2
                  className={`h-3.5 w-3.5 shrink-0 ${
                    step.done ? 'text-emerald-500' : 'animate-pulse text-indigo-500'
                  }`}
                />
                <span className={step.done ? 'font-medium text-slate-800 dark:text-slate-200' : 'text-slate-500 dark:text-slate-400'}>
                  {step.label}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
