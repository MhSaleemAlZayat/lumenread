using PdfTts.Domain.Common;
using PdfTts.Domain.Enums;
using PdfTts.Domain.ValueObjects;

namespace PdfTts.Application.Abstractions.Tts;

public sealed record VoiceInfo(
    string Id,
    string Name,
    TtsEngineType Engine,
    SupportedLanguage Language,
    string Gender);

public sealed record SynthesisRequest(
    string Text,
    VoiceId VoiceId,
    PlaybackSpeed Speed);

public sealed record SynthesizedAudio(
    byte[] AudioBytes,
    string ContentType,
    int SampleRate);

public interface ITtsEngine
{
    TtsEngineType EngineType { get; }
    bool IsAvailable { get; }
    IReadOnlyList<VoiceInfo> GetVoices();
    Task<Result<SynthesizedAudio>> SynthesizeAsync(SynthesisRequest request, CancellationToken ct);
}

public interface ITtsEngineRouter
{
    IReadOnlyList<VoiceInfo> GetAllVoices(SupportedLanguage? languageFilter = null);
    VoiceInfo? FindVoice(string voiceId);
    ITtsEngine? ResolveEngine(string voiceId);
}

public interface IAudioCacheService
{
    bool TryGet(string cacheKey, out SynthesizedAudio? audio);
    void Set(string cacheKey, SynthesizedAudio audio);
}
