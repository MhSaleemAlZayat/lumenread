import type { SupportedLanguage } from './library';

export type TtsEngineType = 0 | 1; // 0 = Kokoro, 1 = Piper

export interface VoiceDto {
  id: string;
  name: string;
  engine: TtsEngineType;
  language: SupportedLanguage;
  gender: string;
}
