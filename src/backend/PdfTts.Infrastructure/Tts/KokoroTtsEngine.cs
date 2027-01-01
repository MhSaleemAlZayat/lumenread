using System.Diagnostics;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using PdfTts.Application.Abstractions.Tts;
using PdfTts.Domain.Common;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;
using SherpaOnnx;

namespace PdfTts.Infrastructure.Tts;

public sealed class KokoroOptions
{
    public const string SectionName = "Tts:Kokoro";
    public string ModelPath { get; set; } = Path.Combine("models", "kokoro", "model.onnx");
    public string VoicesPath { get; set; } = Path.Combine("models", "kokoro", "voices.bin");
    public string TokensPath { get; set; } = Path.Combine("models", "kokoro", "tokens.txt");
    public string DataDir { get; set; } = Path.Combine("models", "kokoro", "espeak-ng-data");
    // Empirically tuned: on 8-logical-core (4-physical-core) CPUs, 2 threads avoids hyperthread
    // contention and ONNX arena memory spikes while outperforming 4 and 6 threads on long sentences.
    public int NumThreads { get; set; } = Math.Clamp(Environment.ProcessorCount / 4, 2, 4);
}

public sealed class KokoroTtsEngine : ITtsEngine, IDisposable
{
    private static readonly (int SpeakerId, VoiceInfo Voice)[] DefaultCatalog =
    [
        (0, new VoiceInfo("kokoro_af_heart", "Heart (US Female)", TtsEngineType.Kokoro, SupportedLanguage.En, "Female")),
        (3, new VoiceInfo("kokoro_af_bella", "Bella (US Female)", TtsEngineType.Kokoro, SupportedLanguage.En, "Female")),
        (9, new VoiceInfo("kokoro_af_sarah", "Sarah (US Female)", TtsEngineType.Kokoro, SupportedLanguage.En, "Female")),
        (11, new VoiceInfo("kokoro_am_adam", "Adam (US Male)", TtsEngineType.Kokoro, SupportedLanguage.En, "Male")),
        (16, new VoiceInfo("kokoro_am_michael", "Michael (US Male)", TtsEngineType.Kokoro, SupportedLanguage.En, "Male")),
        (20, new VoiceInfo("kokoro_bf_emma", "Emma (UK Female)", TtsEngineType.Kokoro, SupportedLanguage.En, "Female")),
        (25, new VoiceInfo("kokoro_bm_george", "George (UK Male)", TtsEngineType.Kokoro, SupportedLanguage.En, "Male")),
    ];

    private readonly ILogger<KokoroTtsEngine> _logger;
    private readonly SemaphoreSlim _gate = new(1, 1);
    private readonly OfflineTts? _tts;
    private readonly int _numThreads;
    private readonly Dictionary<string, int> _speakerMap = new(StringComparer.OrdinalIgnoreCase);
    private readonly IReadOnlyList<VoiceInfo> _voices = [];

    public KokoroTtsEngine(IOptions<KokoroOptions> options, ILogger<KokoroTtsEngine> logger)
    {
        _logger = logger;
        var cfg = options.Value;
        _numThreads = Math.Max(1, cfg.NumThreads);

        if (!HasRequiredFiles(cfg))
        {
            _logger.LogWarning(
                "Kokoro TTS engine is not ready. Place model.onnx, voices.bin, tokens.txt, and espeak-ng-data under {ModelDir}.",
                Path.GetDirectoryName(cfg.ModelPath) ?? "models/kokoro");
            return;
        }

        try
        {
            var ttsConfig = new OfflineTtsConfig();
            ttsConfig.Model.Kokoro.Model = cfg.ModelPath;
            ttsConfig.Model.Kokoro.Voices = cfg.VoicesPath;
            ttsConfig.Model.Kokoro.Tokens = cfg.TokensPath;
            ttsConfig.Model.Kokoro.DataDir = cfg.DataDir;
            ttsConfig.Model.NumThreads = _numThreads;
            ttsConfig.Model.Provider = "cpu";

            _tts = new OfflineTts(ttsConfig);
            var numSpeakers = _tts.NumSpeakers;

            var activeVoices = new List<VoiceInfo>();
            foreach (var (speakerId, voice) in DefaultCatalog)
            {
                if (speakerId < numSpeakers)
                {
                    _speakerMap[voice.Id] = speakerId;
                    activeVoices.Add(voice);
                }
            }

            _voices = activeVoices;
            _logger.LogInformation(
                "Kokoro TTS initialized with {VoiceCount} voice(s) (model speakers: {NumSpeakers}, threads: {NumThreads})",
                _voices.Count,
                numSpeakers,
                _numThreads);
        }
        catch (Exception ex)
        {
            _logger.LogCritical(ex, "Failed to initialize Kokoro ONNX session from {ModelPath}", cfg.ModelPath);
            _tts?.Dispose();
            _tts = null;
        }
    }

    public TtsEngineType EngineType => TtsEngineType.Kokoro;

    public bool IsAvailable => _tts is not null && _voices.Count > 0;

    public IReadOnlyList<VoiceInfo> GetVoices() => _voices;

    public async Task<Result<SynthesizedAudio>> SynthesizeAsync(SynthesisRequest request, CancellationToken ct)
    {
        if (_tts is null || !IsAvailable)
        {
            return Result.Failure<SynthesizedAudio>(TtsErrors.EngineUnavailable);
        }

        if (!_speakerMap.TryGetValue(request.VoiceId.Value, out var speakerId))
        {
            return Result.Failure<SynthesizedAudio>(TtsErrors.VoiceNotFound);
        }

        var gateSw = Stopwatch.StartNew();
        await _gate.WaitAsync(ct);
        gateSw.Stop();
        var gateWaitMs = gateSw.Elapsed.TotalMilliseconds;

        var genSw = Stopwatch.StartNew();
        try
        {
            ct.ThrowIfCancellationRequested();

            // Use GenerateWithCallback so cancelling ct stops native generation between chunks
            // instead of holding _gate for the entire aborted sentence. Pass CancellationToken.None
            // to Task.Run so _gate is never released while native SherpaOnnx code is still running.
            OfflineTtsCallback callback = (_, _) => ct.IsCancellationRequested ? 0 : 1;
            var audio = await Task.Run(
                () =>
                {
                    var generated = _tts.GenerateWithCallback(
                        request.Text,
                        (float)request.Speed.Value,
                        speakerId,
                        callback);
                    GC.KeepAlive(callback);
                    return generated;
                },
                CancellationToken.None);

            genSw.Stop();
            var generateMs = genSw.Elapsed.TotalMilliseconds;

            if (ct.IsCancellationRequested)
            {
                _logger.LogDebug(
                    "Kokoro synthesis cancelled for {VoiceId} ({TextLength} chars, gateWait={GateWaitMs:0.0}ms, generate={GenerateMs:0.0}ms)",
                    request.VoiceId.Value,
                    request.Text.Length,
                    gateWaitMs,
                    generateMs);
                ct.ThrowIfCancellationRequested();
            }

            if (audio is null || audio.NumSamples <= 0)
            {
                return Result.Failure<SynthesizedAudio>(TtsErrors.SynthesisFailed);
            }

            var audioSec = audio.SampleRate > 0 ? (double)audio.NumSamples / audio.SampleRate : 0.0;
            _logger.LogInformation(
                "Kokoro synthesized {TextLength} chars for {VoiceId} (gateWait={GateWaitMs:0.0}ms, generate={GenerateMs:0.0}ms, audio={AudioSec:0.2}s, threads={NumThreads})",
                request.Text.Length,
                request.VoiceId.Value,
                gateWaitMs,
                generateMs,
                audioSec,
                _numThreads);

            var wavBytes = WavEncoder.FromFloat32Mono(audio.Samples, audio.SampleRate);
            return Result.Success(new SynthesizedAudio(wavBytes, "audio/wav", audio.SampleRate));
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Kokoro synthesis failed for voice {VoiceId}", request.VoiceId.Value);
            return Result.Failure<SynthesizedAudio>(TtsErrors.SynthesisFailed);
        }
        finally
        {
            _gate.Release();
        }
    }

    private static bool HasRequiredFiles(KokoroOptions cfg) =>
        File.Exists(cfg.ModelPath) &&
        File.Exists(cfg.VoicesPath) &&
        File.Exists(cfg.TokensPath) &&
        Directory.Exists(cfg.DataDir);

    public void Dispose()
    {
        _tts?.Dispose();
        _gate.Dispose();
    }
}
