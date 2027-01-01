using System.Buffers.Binary;
using System.Text;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using PdfTts.Application.Abstractions.Tts;
using PdfTts.Domain.Enums;
using PdfTts.Infrastructure;
using PdfTts.Infrastructure.Language;
using PdfTts.Infrastructure.Tts;

namespace PdfTts.Api.IntegrationTests.Infrastructure;

public sealed class TtsInfrastructureTests : IDisposable
{
    private readonly string _tempDir = Path.Combine(Path.GetTempPath(), $"pdftts-piper-test-{Guid.NewGuid():N}");

    [Theory]
    [InlineData("Hello from Clean Architecture.", SupportedLanguage.En)]
    [InlineData("مرحباً بكم في قارئ الكتب.", SupportedLanguage.Ar)]
    [InlineData("12345", SupportedLanguage.Ar)]
    public void UnicodeLanguageDetector_ShouldDetectArabicAndEnglish(string input, SupportedLanguage expected)
    {
        var detector = new UnicodeLanguageDetector();
        var fallback = input == "12345" ? SupportedLanguage.Ar : SupportedLanguage.En;

        Assert.Equal(expected, detector.Detect(input, fallback));
    }

    [Fact]
    public void AudioCacheService_ShouldEvictLeastRecentlyUsedEntry()
    {
        var cache = new AudioCacheService(maxEntries: 2);
        var a1 = new SynthesizedAudio([1], "audio/wav", 22050);
        var a2 = new SynthesizedAudio([2], "audio/wav", 22050);
        var a3 = new SynthesizedAudio([3], "audio/wav", 22050);

        cache.Set("k1", a1);
        cache.Set("k2", a2);
        // Touch k1 so k2 becomes least recently used
        Assert.True(cache.TryGet("k1", out _));

        cache.Set("k3", a3);

        Assert.True(cache.TryGet("k1", out _));
        Assert.False(cache.TryGet("k2", out _));
        Assert.True(cache.TryGet("k3", out _));
    }

    [Fact]
    public void PiperTtsEngine_ShouldDiscoverArabicAndEnglishModelsFromDirectory()
    {
        Directory.CreateDirectory(_tempDir);
        File.WriteAllBytes(Path.Combine(_tempDir, "ar_JO-kareem-medium.onnx"), [0x01]);
        File.WriteAllText(Path.Combine(_tempDir, "ar_JO-kareem-medium.onnx.json"), """{"audio":{"sample_rate":22050}}""");
        File.WriteAllBytes(Path.Combine(_tempDir, "en_US-lessac-medium.onnx"), [0x01]);
        File.WriteAllBytes(Path.Combine(_tempDir, "fr_FR-siwis-medium.onnx"), [0x01]); // Unsupported language ignored

        var engine = new PiperTtsEngine(
            Options.Create(new PiperOptions
            {
                ExecutablePath = Path.Combine(_tempDir, "missing-piper.exe"),
                ModelsDirectory = _tempDir
            }),
            NullLogger<PiperTtsEngine>.Instance);

        var voices = engine.GetVoices();
        Assert.Equal(2, voices.Count);
        Assert.Contains(voices, v => v.Id == "ar_JO-kareem-medium" && v.Language == SupportedLanguage.Ar);
        Assert.Contains(voices, v => v.Id == "en_US-lessac-medium" && v.Language == SupportedLanguage.En);
        Assert.False(engine.IsAvailable); // Executable doesn't exist yet
    }

    [Fact]
    public void BuildWavFromPcm16Mono_ShouldWriteValidRiffHeader()
    {
        var pcm = new byte[100];
        var wav = PiperTtsEngine.BuildWavFromPcm16Mono(pcm, 22050);

        Assert.Equal(144, wav.Length);
        Assert.Equal("RIFF", Encoding.ASCII.GetString(wav, 0, 4));
        Assert.Equal("WAVE", Encoding.ASCII.GetString(wav, 8, 4));
        Assert.Equal(22050, BinaryPrimitives.ReadInt32LittleEndian(wav.AsSpan(24, 4)));
        Assert.Equal(100, BinaryPrimitives.ReadInt32LittleEndian(wav.AsSpan(40, 4)));
    }

    [Fact]
    public void WavEncoder_FromFloat32Mono_ShouldClampAndEncodeSamples()
    {
        float[] samples = [-1.5f, 0.0f, 1.5f];
        var wav = WavEncoder.FromFloat32Mono(samples, 24000);

        Assert.Equal(44 + 6, wav.Length);
        Assert.Equal(24000, BinaryPrimitives.ReadInt32LittleEndian(wav.AsSpan(24, 4)));
        Assert.Equal(short.MinValue + 1, BinaryPrimitives.ReadInt16LittleEndian(wav.AsSpan(44, 2)));
        Assert.Equal(0, BinaryPrimitives.ReadInt16LittleEndian(wav.AsSpan(46, 2)));
        Assert.Equal(short.MaxValue, BinaryPrimitives.ReadInt16LittleEndian(wav.AsSpan(48, 2)));
    }

    [Theory]
    [InlineData(12500, 25000, 0.5)]
    [InlineData(0, 24000, 0.0)]
    [InlineData(100, 0, 0.0)]
    public void WavEncoder_GetDurationSeconds_ShouldUseActualSampleCount(
        int sampleCount,
        int sampleRate,
        double expectedSeconds)
    {
        Assert.Equal(expectedSeconds, WavEncoder.GetDurationSeconds(sampleCount, sampleRate));
    }

    [Fact]
    public void KokoroTtsEngine_WhenModelFilesMissing_ShouldDegradeGracefully()
    {
        using var engine = new KokoroTtsEngine(
            Options.Create(new KokoroOptions
            {
                ModelPath = Path.Combine(_tempDir, "missing.onnx"),
                VoicesPath = Path.Combine(_tempDir, "missing.bin"),
                TokensPath = Path.Combine(_tempDir, "missing.txt"),
                DataDir = Path.Combine(_tempDir, "missing-espeak")
            }),
            NullLogger<KokoroTtsEngine>.Instance);

        Assert.Equal(TtsEngineType.Kokoro, engine.EngineType);
        Assert.False(engine.IsAvailable);
        Assert.Empty(engine.GetVoices());
    }

    [Fact]
    public void AddInfrastructure_ShouldBindKokoroNumThreadsFromConfiguration()
    {
        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Tts:Kokoro:NumThreads"] = "6"
            })
            .Build();

        var services = new ServiceCollection();
        services.AddInfrastructure(config);
        using var provider = services.BuildServiceProvider();

        var options = provider.GetRequiredService<IOptions<KokoroOptions>>().Value;
        Assert.Equal(6, options.NumThreads);
    }

    public void Dispose()
    {
        if (Directory.Exists(_tempDir))
        {
            Directory.Delete(_tempDir, recursive: true);
        }
    }
}
