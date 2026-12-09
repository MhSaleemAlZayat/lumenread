using PdfTts.Application.Abstractions.Tts;
using PdfTts.Domain.Enums;

namespace PdfTts.Infrastructure.Tts;

public sealed class TtsEngineRouter(IEnumerable<ITtsEngine> engines) : ITtsEngineRouter
{
    private readonly IReadOnlyList<ITtsEngine> _engines = engines.ToList();

    public IReadOnlyList<VoiceInfo> GetAllVoices(SupportedLanguage? languageFilter = null)
    {
        return _engines
            .SelectMany(e => e.GetVoices())
            .Where(v => languageFilter is null || v.Language == languageFilter)
            .OrderBy(v => v.Language)
            .ThenBy(v => v.Engine)
            .ThenBy(v => v.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    public VoiceInfo? FindVoice(string voiceId)
    {
        if (string.IsNullOrWhiteSpace(voiceId))
        {
            return null;
        }

        return _engines
            .SelectMany(e => e.GetVoices())
            .FirstOrDefault(v => string.Equals(v.Id, voiceId, StringComparison.OrdinalIgnoreCase));
    }

    public ITtsEngine? ResolveEngine(string voiceId)
    {
        if (string.IsNullOrWhiteSpace(voiceId))
        {
            return null;
        }

        return _engines.FirstOrDefault(engine =>
            engine.GetVoices().Any(v => string.Equals(v.Id, voiceId, StringComparison.OrdinalIgnoreCase)));
    }
}
