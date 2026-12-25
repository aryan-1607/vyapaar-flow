import { Moon, Sun } from 'lucide-react';
import toast from 'react-hot-toast';
import { useTheme } from '../theme/ThemeContext';
import { getErrorMessage } from '../utils/errors';

export function ThemeToggle({ className = '', showLabel = true, compact = false }) {
  const { isDark, setTheme, savingTheme } = useTheme();

  const handleToggle = async () => {
    try {
      await setTheme(isDark ? 'light' : 'dark');
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={handleToggle}
      disabled={savingTheme}
      className={`theme-toggle inline-flex shrink-0 items-center gap-2 rounded-full border border-slate-300/80 bg-white/75 px-1.5 py-1 text-xs font-bold text-slate-700 shadow-xs backdrop-blur transition-colors hover:border-slate-400 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6F61] disabled:cursor-wait disabled:opacity-70 dark:border-white/15 dark:bg-white/[0.06] dark:text-slate-200 dark:hover:border-white/30 dark:hover:bg-white/10 ${className}`}
    >
      <span
        className={`relative inline-flex h-6 shrink-0 items-center rounded-full bg-slate-200/90 p-0.5 transition-colors duration-300 dark:bg-slate-700/80 ${
          compact ? 'w-10' : 'w-11'
        }`}
        aria-hidden="true"
      >
        <span
          className={`flex h-5 w-5 items-center justify-center rounded-full bg-white text-amber-500 shadow-sm transition-all duration-300 ease-out dark:bg-slate-950 dark:text-indigo-300 ${
            isDark ? (compact ? 'translate-x-4' : 'translate-x-5') : 'translate-x-0'
          }`}
        >
          {isDark ? <Moon className="h-3 w-3" /> : <Sun className="h-3.5 w-3.5" />}
        </span>
      </span>
      {showLabel && <span className="pr-1.5">{isDark ? 'Dark' : 'Light'}</span>}
    </button>
  );
}
