using PdfTts.Application.Abstractions.Tts;
using PdfTts.Domain.Enums;

namespace PdfTts.Application.DTOs;

public sealed record VoiceDto(
    string Id,
    string Name,
    TtsEngineType Engine,
    SupportedLanguage Language,
    string Gender)
{
    public static VoiceDto FromVoiceInfo(VoiceInfo voice) => new(
        voice.Id,
        voice.Name,
        voice.Engine,
        voice.Language,
        voice.Gender);
}
