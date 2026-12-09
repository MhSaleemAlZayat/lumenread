using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using FluentValidation;
using Microsoft.Extensions.Logging;
using PdfTts.Application.Abstractions.Observability;
using PdfTts.Application.Abstractions.Tts;
using PdfTts.Domain.Common;
using PdfTts.Domain.Errors;
using PdfTts.Domain.ValueObjects;

namespace PdfTts.Application.Features.Tts;

public sealed class SynthesizeSentenceHandler(
    ITtsEngineRouter engineRouter,
    IAudioCacheService audioCache,
    IValidator<SynthesizeSentenceCommand> validator,
    IAppMetrics metrics,
    ILogger<SynthesizeSentenceHandler> logger)
{
    private const double SlowSynthesisThresholdMs = 2000;

    public async Task<Result<SynthesizedAudio>> HandleAsync(
        SynthesizeSentenceCommand command,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(command, ct);
        if (!validation.IsValid)
        {
            var first = validation.Errors[0];
            logger.LogWarning("Rejected TTS synthesis request: {ErrorCode}", first.ErrorCode);
            return Result.Failure<SynthesizedAudio>(new Error(first.ErrorCode, first.ErrorMessage));
        }

        var voiceIdResult = VoiceId.Create(command.VoiceId);
        if (voiceIdResult.IsFailure)
        {
            return Result.Failure<SynthesizedAudio>(voiceIdResult.Error);
        }

        var speedResult = PlaybackSpeed.Create(command.Speed);
        if (speedResult.IsFailure)
        {
            return Result.Failure<SynthesizedAudio>(speedResult.Error);
        }

        var voiceInfo = engineRouter.FindVoice(voiceIdResult.Value.Value);
        if (voiceInfo is null)
        {
            logger.LogWarning("Requested unknown voice {VoiceId}", voiceIdResult.Value.Value);
            return Result.Failure<SynthesizedAudio>(TtsErrors.VoiceNotFound);
        }

        var engine = engineRouter.ResolveEngine(voiceInfo.Id);
        if (engine is null || !engine.IsAvailable)
        {
            logger.LogWarning("TTS engine {Engine} is unavailable for voice {VoiceId}", voiceInfo.Engine, voiceInfo.Id);
            return Result.Failure<SynthesizedAudio>(TtsErrors.EngineUnavailable);
        }

        var normalizedText = command.Text.Trim();
        var cacheKey = ComputeCacheKey(normalizedText, voiceInfo.Id, speedResult.Value.Value);

        var sw = Stopwatch.StartNew();
        if (audioCache.TryGet(cacheKey, out var cachedAudio) && cachedAudio is not null)
        {
            sw.Stop();
            metrics.RecordCacheHit();
            metrics.RecordTtsSynthesis(
                voiceInfo.Engine.ToString(),
                voiceInfo.Language.ToString(),
                cacheHit: true,
                sw.Elapsed.TotalMilliseconds);

            logger.LogDebug(
                "Audio cache hit for {VoiceId} ({TextLength} chars) in {ElapsedMs:0.0}ms",
                voiceInfo.Id,
                normalizedText.Length,
                sw.Elapsed.TotalMilliseconds);

            return Result.Success(cachedAudio);
        }

        metrics.RecordCacheMiss();
        var request = new SynthesisRequest(normalizedText, voiceIdResult.Value, speedResult.Value);
        var result = await engine.SynthesizeAsync(request, ct);
        sw.Stop();

        if (result.IsFailure)
        {
            metrics.RecordTtsError(voiceInfo.Engine.ToString(), result.Error.Code);
            logger.LogError(
                "TTS synthesis failed with {ErrorCode} on {Engine} for {VoiceId} ({TextLength} chars)",
                result.Error.Code,
                voiceInfo.Engine,
                voiceInfo.Id,
                normalizedText.Length);
            return result;
        }

        audioCache.Set(cacheKey, result.Value);
        metrics.RecordTtsSynthesis(
            voiceInfo.Engine.ToString(),
            voiceInfo.Language.ToString(),
            cacheHit: false,
            sw.Elapsed.TotalMilliseconds);

        if (sw.Elapsed.TotalMilliseconds > SlowSynthesisThresholdMs)
        {
            logger.LogWarning(
                "Slow TTS synthesis on {Engine} ({VoiceId}, {TextLength} chars) took {ElapsedMs:0.0}ms",
                voiceInfo.Engine,
                voiceInfo.Id,
                normalizedText.Length,
                sw.Elapsed.TotalMilliseconds);
        }
        else
        {
            logger.LogDebug(
                "Synthesized {TextLength} chars with {Engine} ({VoiceId}) in {ElapsedMs:0.0}ms",
                normalizedText.Length,
                voiceInfo.Engine,
                voiceInfo.Id,
                sw.Elapsed.TotalMilliseconds);
        }

        return result;
    }

    public static string ComputeCacheKey(string normalizedText, string voiceId, double speed)
    {
        var raw = string.Create(
            CultureInfo.InvariantCulture,
            $"{voiceId}|{speed:0.00}|{normalizedText}");
        var hash = SHA256.HashData(Encoding.UTF8.GetBytes(raw));
        return Convert.ToHexString(hash);
    }
}
