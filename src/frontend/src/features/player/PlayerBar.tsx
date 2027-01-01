import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Clock, Download, Loader2, Pause, Play, SkipBack, SkipForward, Volume2 } from 'lucide-react';
import { formatEtaDuration, type ReadingEta } from '../../services/etaCalculator';
import { previewVoice } from '../../services/ttsApi';
import type { PageSentence } from '../../types/reader';
import type { VoiceDto } from '../../types/tts';

interface PlayerBarProps {
  voices: VoiceDto[];
  selectedVoiceId: string | null;
  speed: number;
  isPlaying: boolean;
  isBuffering: boolean;
  hasSentences: boolean;
  activeSentence: PageSentence | null;
  eta: ReadingEta | null;
  error: string | null;
  onTogglePlay: () => void;
  onStep: (delta: number) => void;
  onSpeedChange: (speed: number) => void;
  onVoiceChange: (voiceId: string) => void;
  onPrepareKokoroAudio: () => void;
  preparation: { isPreparing: boolean; completed: number; total: number } | null;
}

export function PlayerBar({
  voices,
  selectedVoiceId,
  speed,
  isPlaying,
  isBuffering,
  hasSentences,
  activeSentence,
  eta,
  error,
  onTogglePlay,
  onStep,
  onSpeedChange,
  onVoiceChange,
  onPrepareKokoroAudio,
  preparation,
}: PlayerBarProps) {
  const { t, i18n } = useTranslation();
  const uiLocale: 'en' | 'ar' = i18n.language === 'ar' ? 'ar' : 'en';
  const [previewing, setPreviewing] = useState(false);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  const englishVoices = voices.filter((v) => v.language === 0);
  const arabicVoices = voices.filter((v) => v.language === 1);

  const handlePreview = async () => {
    if (!selectedVoiceId || previewing) return;

    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }

    setPreviewing(true);
    try {
      const blob = await previewVoice(selectedVoiceId);
      const url = URL.createObjectURL(blob);
      previewUrlRef.current = url;
      const audio = new Audio(url);
      previewAudioRef.current = audio;
      audio.onended = () => {
        URL.revokeObjectURL(url);
        previewUrlRef.current = null;
        setPreviewing(false);
      };
      audio.onerror = () => {
        URL.revokeObjectURL(url);
        previewUrlRef.current = null;
        setPreviewing(false);
      };
      await audio.play();
    } catch {
      setPreviewing(false);
    }
  };

  return (
    <div className="border-t border-slate-800 bg-slate-900/95 px-4 py-3 backdrop-blur">
      <div className="mx-auto flex max-w-5xl flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Transport controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onStep(-1)}
              disabled={!hasSentences || preparation?.isPreparing}
              aria-label={t('reader.prevSentence')}
              className="rounded-lg border border-slate-700 p-2 text-slate-300 transition hover:border-indigo-500 disabled:opacity-40"
            >
              <SkipBack className="h-4 w-4 rtl:rotate-180" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              disabled={!hasSentences || !selectedVoiceId || preparation?.isPreparing}
              aria-label={isPlaying ? t('player.pause') : t('player.play')}
              className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-600 text-white shadow transition hover:bg-indigo-500 disabled:opacity-40"
            >
              {isBuffering ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : isPlaying ? (
                <Pause className="h-5 w-5" />
              ) : (
                <Play className="h-5 w-5 translate-x-0.5 rtl:-translate-x-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onStep(1)}
              disabled={!hasSentences || preparation?.isPreparing}
              aria-label={t('reader.nextSentence')}
              className="rounded-lg border border-slate-700 p-2 text-slate-300 transition hover:border-indigo-500 disabled:opacity-40"
            >
              <SkipForward className="h-4 w-4 rtl:rotate-180" />
            </button>
          </div>

          {/* Speed slider */}
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <span className="font-medium text-slate-400">{t('player.speed')}</span>
            <input
              type="range"
              min={0.5}
              max={2.5}
              step={0.1}
              value={speed}
              onChange={(e) => onSpeedChange(Number(e.target.value))}
              className="w-24 accent-indigo-500"
            />
            <span className="w-10 text-end font-mono font-semibold text-indigo-300">
              {speed.toFixed(1)}x
            </span>
          </label>

          {/* Voice picker + 1-click preview */}
          <div className="flex items-center gap-2">
            {voices.length > 0 ? (
              <>
                <select
                  aria-label={t('player.voice')}
                  value={selectedVoiceId ?? ''}
                  onChange={(e) => onVoiceChange(e.target.value)}
                  className="max-w-56 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                >
                  {englishVoices.length > 0 && (
                    <optgroup label={t('player.englishVoices')}>
                      {englishVoices.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} ({v.engine === 0 ? 'Kokoro' : 'Piper'})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {arabicVoices.length > 0 && (
                    <optgroup label={t('player.arabicVoices')}>
                      {arabicVoices.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name} ({v.engine === 0 ? 'Kokoro' : 'Piper'})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>

                <button
                  type="button"
                  onClick={() => void handlePreview()}
                  disabled={!selectedVoiceId || previewing || preparation?.isPreparing}
                  title={t('player.previewVoice')}
                  aria-label={t('player.previewVoice')}
                  className="rounded-lg border border-slate-700 p-1.5 text-slate-300 transition hover:border-indigo-500 hover:text-indigo-300 disabled:opacity-40"
                >
                  {previewing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
                {selectedVoiceId?.startsWith('kokoro_') && (
                  <button
                    type="button"
                    onClick={onPrepareKokoroAudio}
                    disabled={!activeSentence || isPlaying || preparation?.isPreparing}
                    title={isPlaying ? t('player.pauseBeforeKokoroPrep') : t('player.prepareKokoro')}
                    aria-label={
                      preparation?.isPreparing
                        ? t('player.preparingKokoro', preparation)
                        : t('player.prepareKokoro')
                    }
                    className="flex items-center gap-1.5 rounded-lg border border-slate-700 px-2 py-1.5 text-xs text-slate-300 transition hover:border-indigo-500 hover:text-indigo-300 disabled:opacity-40"
                  >
                    {preparation?.isPreparing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    <span className="hidden sm:inline">
                      {preparation?.isPreparing
                        ? t('player.preparingKokoro', preparation)
                        : preparation && preparation.completed === preparation.total && preparation.total > 0
                          ? t('player.kokoroPrepared', { count: preparation.total })
                          : t('player.prepareKokoro')}
                    </span>
                  </button>
                )}
              </>
            ) : (
              <span className="text-xs text-amber-300/90">{t('player.noVoices')}</span>
            )}
          </div>
        </div>

        {/* Active sentence / status + live speed-adjusted ETA */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <p
            dir={activeSentence?.language === 'ar' ? 'rtl' : 'ltr'}
            className="line-clamp-1 flex-1 text-start text-slate-300"
          >
            {error ? (
              <span className="text-rose-300">{error}</span>
            ) : isBuffering ? (
              <span className="text-indigo-300">{t('player.buffering')}</span>
            ) : activeSentence ? (
              activeSentence.text
            ) : (
              <span className="text-slate-500">{t('reader.clickSentenceHint')}</span>
            )}
          </p>

          {eta && (
            <span className="flex shrink-0 items-center gap-1.5 text-slate-400">
              <Clock className="h-3.5 w-3.5 text-indigo-400" />
              <span>
                {t('player.eta', {
                  page: formatEtaDuration(eta.pageMinutes, uiLocale),
                  book: formatEtaDuration(eta.bookMinutes, uiLocale),
                })}
              </span>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
