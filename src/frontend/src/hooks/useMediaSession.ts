import { useEffect } from 'react';

interface UseMediaSessionParams {
  bookTitle: string;
  currentPage: number;
  pageCount: number;
  isPlaying: boolean;
  onPlay: () => void;
  onPause: () => void;
  onPreviousSentence: () => void;
  onNextSentence: () => void;
}

export function useMediaSession({
  bookTitle,
  currentPage,
  pageCount,
  isPlaying,
  onPlay,
  onPause,
  onPreviousSentence,
  onNextSentence,
}: UseMediaSessionParams): void {
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }

    const session = navigator.mediaSession;
    if (typeof MediaMetadata !== 'undefined') {
      session.metadata = new MediaMetadata({
        title: bookTitle,
        artist: 'LumenRead',
        album: pageCount > 0 ? `Page ${currentPage} / ${pageCount}` : 'PDF Read-Along',
      });
    }
    session.playbackState = isPlaying ? 'playing' : 'paused';
  }, [bookTitle, currentPage, pageCount, isPlaying]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }

    const session = navigator.mediaSession;
    const actions: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
      ['play', onPlay],
      ['pause', onPause],
      ['previoustrack', onPreviousSentence],
      ['seekbackward', onPreviousSentence],
      ['nexttrack', onNextSentence],
      ['seekforward', onNextSentence],
    ];

    for (const [action, handler] of actions) {
      try {
        session.setActionHandler(action, handler);
      } catch {
        // Browser may not support a specific action
      }
    }

    return () => {
      for (const [action] of actions) {
        try {
          session.setActionHandler(action, null);
        } catch {
          // Ignore unsupported action cleanup
        }
      }
    };
  }, [onPlay, onPause, onPreviousSentence, onNextSentence]);
}
