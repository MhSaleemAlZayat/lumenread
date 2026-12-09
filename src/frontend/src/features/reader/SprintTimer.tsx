import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Timer, X } from 'lucide-react';

interface SprintTimerProps {
  onSprintExpired: () => void;
  onCancelPendingPause: () => void;
}

const PRESET_MINUTES = [15, 20, 25, 45] as const;

function formatCountdown(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function SprintTimer({ onSprintExpired, onCancelPendingPause }: SprintTimerProps) {
  const { t } = useTranslation();
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [finishingSentence, setFinishingSentence] = useState(false);

  useEffect(() => {
    if (remainingSeconds === null || remainingSeconds <= 0) return;

    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          setFinishingSentence(true);
          onSprintExpired();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [remainingSeconds, onSprintExpired]);

  const handleStart = (minutes: number) => {
    if (minutes <= 0) return;
    onCancelPendingPause();
    setFinishingSentence(false);
    setRemainingSeconds(minutes * 60);
  };

  const handleStop = () => {
    onCancelPendingPause();
    setFinishingSentence(false);
    setRemainingSeconds(null);
  };

  if (remainingSeconds !== null) {
    return (
      <div className="flex items-center gap-1.5 rounded-lg border border-violet-500/60 bg-violet-500/15 px-2.5 py-1 text-xs font-medium text-violet-200">
        <Timer className={`h-3.5 w-3.5 ${finishingSentence ? 'animate-pulse text-amber-300' : ''}`} />
        <span className="font-mono">
          {finishingSentence ? t('sprint.finishingSentence') : formatCountdown(remainingSeconds)}
        </span>
        <button
          type="button"
          onClick={handleStop}
          aria-label={t('sprint.stop')}
          className="ms-0.5 rounded p-0.5 text-violet-300 transition hover:bg-violet-500/20 hover:text-white"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
    );
  }

  return (
    <label className="flex items-center gap-1.5 text-xs text-slate-300">
      <Timer className="h-3.5 w-3.5 text-violet-400" />
      <select
        aria-label={t('sprint.startLabel')}
        value=""
        onChange={(e) => {
          const mins = Number(e.target.value);
          if (!Number.isNaN(mins) && mins > 0) {
            handleStart(mins);
          }
        }}
        className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-200 focus:border-violet-500 focus:outline-none"
      >
        <option value="" disabled>
          {t('sprint.label')}
        </option>
        {PRESET_MINUTES.map((mins) => (
          <option key={mins} value={mins}>
            {t('sprint.minutes', { count: mins })}
          </option>
        ))}
      </select>
    </label>
  );
}
