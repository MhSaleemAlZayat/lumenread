using PdfTts.Application.Abstractions.Tts;
using PdfTts.Application.DTOs;
using PdfTts.Domain.Common;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;

namespace PdfTts.Application.Features.Tts;

public sealed class ListVoicesHandler(ITtsEngineRouter engineRouter)
{
    public IReadOnlyList<VoiceDto> Handle(SupportedLanguage? languageFilter = null)
    {
        return engineRouter
            .GetAllVoices(languageFilter)
            .Select(VoiceDto.FromVoiceInfo)
            .ToList();
    }
}

public sealed class PreviewVoiceHandler(
    ITtsEngineRouter engineRouter,
    SynthesizeSentenceHandler synthesizeHandler)
{
    private const string EnglishSample = "Hello! I will read your PDF books clearly while you follow along.";
    private const string ArabicSample = "مرحباً! سأقرأ لك كتبك بصوت واضح وهادئ أثناء متابعتك للنص.";

    public Task<Result<SynthesizedAudio>> HandleAsync(string voiceId, CancellationToken ct)
    {
        var voice = engineRouter.FindVoice(voiceId?.Trim() ?? string.Empty);
        if (voice is null)
        {
            return Task.FromResult(Result.Failure<SynthesizedAudio>(TtsErrors.VoiceNotFound));
        }

        var sampleText = voice.Language == SupportedLanguage.Ar ? ArabicSample : EnglishSample;
        return synthesizeHandler.HandleAsync(
            new SynthesizeSentenceCommand(sampleText, voice.Id, 1.0),
            ct);
    }
}
