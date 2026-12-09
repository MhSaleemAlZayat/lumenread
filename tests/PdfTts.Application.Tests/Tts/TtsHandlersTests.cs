using Microsoft.Extensions.Logging.Abstractions;
using PdfTts.Application.Abstractions.Observability;
using PdfTts.Application.Abstractions.Tts;
using PdfTts.Application.Features.Tts;
using PdfTts.Domain.Common;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;

namespace PdfTts.Application.Tests.Tts;

public sealed class TtsHandlersTests
{
    [Fact]
    public async Task Synthesize_ValidRequest_ShouldSynthesizeAndThenHitCache()
    {
        var engine = new FakeTtsEngine(TtsEngineType.Kokoro, [
            new VoiceInfo("af_heart", "Heart (US)", TtsEngineType.Kokoro, SupportedLanguage.En, "Female")
        ]);
        var router = new FakeTtsRouter([engine]);
        var cache = new InMemoryAudioCache();
        var metrics = new FakeMetrics();
        var handler = new SynthesizeSentenceHandler(
            router,
            cache,
            new SynthesizeSentenceValidator(),
            metrics,
            NullLogger<SynthesizeSentenceHandler>.Instance);

        var cmd = new SynthesizeSentenceCommand("Hello world.", "af_heart", 1.25);

        var first = await handler.HandleAsync(cmd, CancellationToken.None);
        var second = await handler.HandleAsync(cmd, CancellationToken.None);

        Assert.True(first.IsSuccess);
        Assert.True(second.IsSuccess);
        Assert.Equal(1, engine.CallCount);
        Assert.Equal(1, metrics.CacheMisses);
        Assert.Equal(1, metrics.CacheHits);
    }

    [Fact]
    public async Task Synthesize_TextExceeding1000Chars_ShouldFailValidation()
    {
        var engine = new FakeTtsEngine(TtsEngineType.Kokoro, []);
        var handler = new SynthesizeSentenceHandler(
            new FakeTtsRouter([engine]),
            new InMemoryAudioCache(),
            new SynthesizeSentenceValidator(),
            new FakeMetrics(),
            NullLogger<SynthesizeSentenceHandler>.Instance);

        var result = await handler.HandleAsync(
            new SynthesizeSentenceCommand(new string('a', 1001), "af_heart", 1.0),
            CancellationToken.None);

        Assert.True(result.IsFailure);
        Assert.Equal(TtsErrors.TextTooLong.Code, result.Error.Code);
        Assert.Equal(0, engine.CallCount);
    }

    [Fact]
    public async Task Synthesize_UnknownVoice_ShouldReturnVoiceNotFound()
    {
        var handler = new SynthesizeSentenceHandler(
            new FakeTtsRouter([]),
            new InMemoryAudioCache(),
            new SynthesizeSentenceValidator(),
            new FakeMetrics(),
            NullLogger<SynthesizeSentenceHandler>.Instance);

        var result = await handler.HandleAsync(
            new SynthesizeSentenceCommand("Hello.", "unknown_voice", 1.0),
            CancellationToken.None);

        Assert.True(result.IsFailure);
        Assert.Equal(TtsErrors.VoiceNotFound, result.Error);
    }

    [Fact]
    public void ListVoices_WithLanguageFilter_ShouldFilterAccurately()
    {
        var kokoro = new FakeTtsEngine(TtsEngineType.Kokoro, [
            new VoiceInfo("af_heart", "Heart", TtsEngineType.Kokoro, SupportedLanguage.En, "Female")
        ]);
        var piper = new FakeTtsEngine(TtsEngineType.Piper, [
            new VoiceInfo("ar_JO-kareem-medium", "Kareem (Arabic)", TtsEngineType.Piper, SupportedLanguage.Ar, "Male")
        ]);
        var handler = new ListVoicesHandler(new FakeTtsRouter([kokoro, piper]));

        var all = handler.Handle();
        var arabicOnly = handler.Handle(SupportedLanguage.Ar);

        Assert.Equal(2, all.Count);
        Assert.Single(arabicOnly);
        Assert.Equal("ar_JO-kareem-medium", arabicOnly[0].Id);
    }

    [Fact]
    public async Task PreviewVoice_ArabicVoice_ShouldUseArabicSampleText()
    {
        var piper = new FakeTtsEngine(TtsEngineType.Piper, [
            new VoiceInfo("ar_JO-kareem-medium", "Kareem (Arabic)", TtsEngineType.Piper, SupportedLanguage.Ar, "Male")
        ]);
        var router = new FakeTtsRouter([piper]);
        var synth = new SynthesizeSentenceHandler(
            router,
            new InMemoryAudioCache(),
            new SynthesizeSentenceValidator(),
            new FakeMetrics(),
            NullLogger<SynthesizeSentenceHandler>.Instance);
        var preview = new PreviewVoiceHandler(router, synth);

        var result = await preview.HandleAsync("ar_JO-kareem-medium", CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.Contains("مرحباً", piper.LastSynthesizedText);
    }

    private sealed class FakeTtsEngine(TtsEngineType engineType, IReadOnlyList<VoiceInfo> voices) : ITtsEngine
    {
        public TtsEngineType EngineType => engineType;
        public bool IsAvailable => true;
        public int CallCount { get; private set; }
        public string LastSynthesizedText { get; private set; } = string.Empty;

        public IReadOnlyList<VoiceInfo> GetVoices() => voices;

        public Task<Result<SynthesizedAudio>> SynthesizeAsync(SynthesisRequest request, CancellationToken ct)
        {
            CallCount++;
            LastSynthesizedText = request.Text;
            return Task.FromResult(Result.Success(new SynthesizedAudio([0x52, 0x49, 0x46, 0x46], "audio/wav", 24000)));
        }
    }

    private sealed class FakeTtsRouter(IReadOnlyList<ITtsEngine> engines) : ITtsEngineRouter
    {
        public IReadOnlyList<VoiceInfo> GetAllVoices(SupportedLanguage? languageFilter = null) =>
            engines
                .SelectMany(e => e.GetVoices())
                .Where(v => languageFilter is null || v.Language == languageFilter)
                .ToList();

        public VoiceInfo? FindVoice(string voiceId) =>
            GetAllVoices().FirstOrDefault(v => string.Equals(v.Id, voiceId, StringComparison.OrdinalIgnoreCase));

        public ITtsEngine? ResolveEngine(string voiceId) =>
            engines.FirstOrDefault(e => e.GetVoices().Any(v => string.Equals(v.Id, voiceId, StringComparison.OrdinalIgnoreCase)));
    }

    private sealed class InMemoryAudioCache : IAudioCacheService
    {
        private readonly Dictionary<string, SynthesizedAudio> _store = [];
        public bool TryGet(string cacheKey, out SynthesizedAudio? audio) => _store.TryGetValue(cacheKey, out audio);
        public void Set(string cacheKey, SynthesizedAudio audio) => _store[cacheKey] = audio;
    }

    private sealed class FakeMetrics : IAppMetrics
    {
        public int CacheHits { get; private set; }
        public int CacheMisses { get; private set; }
        public void RecordTtsSynthesis(string engine, string language, bool cacheHit, double durationMs) { }
        public void RecordTtsError(string engine, string errorType) { }
        public void RecordCacheHit() => CacheHits++;
        public void RecordCacheMiss() => CacheMisses++;
        public void RecordBookUploaded() { }
        public void RecordUnhandledException(string exceptionType) { }
    }
}
