using System.Net;
using System.Net.Http.Json;
using System.Text;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using PdfTts.Application.Abstractions.Tts;
using PdfTts.Application.DTOs;
using PdfTts.Domain.Common;
using PdfTts.Domain.Enums;
using PdfTts.Infrastructure.Tts;

namespace PdfTts.Api.IntegrationTests;

public sealed class TtsEndpointsTests : IClassFixture<TtsEndpointsTests.TtsApiFactory>
{
    private readonly TtsApiFactory _factory;

    public TtsEndpointsTests(TtsApiFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task ListVoices_ShouldReturnAllAndFilterByLanguage()
    {
        using var client = _factory.CreateClient();

        var all = await client.GetFromJsonAsync<List<VoiceDto>>("/api/voices");
        var arabicOnly = await client.GetFromJsonAsync<List<VoiceDto>>("/api/voices?language=ar");

        Assert.NotNull(all);
        Assert.Contains(all, v => v.Id == "test_en_voice");
        Assert.Contains(all, v => v.Id == "test_ar_voice");

        Assert.NotNull(arabicOnly);
        Assert.Single(arabicOnly);
        Assert.Equal("test_ar_voice", arabicOnly[0].Id);
    }

    [Fact]
    public async Task Synthesize_ValidRequest_ShouldReturnWavAudio()
    {
        using var client = _factory.CreateClient();

        var response = await client.PostAsJsonAsync("/api/tts/synthesize", new
        {
            text = "Hello read-along world.",
            voiceId = "test_en_voice",
            speed = 1.2
        });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("audio/wav", response.Content.Headers.ContentType?.MediaType);
        var bytes = await response.Content.ReadAsByteArrayAsync();
        Assert.Equal("RIFF", Encoding.ASCII.GetString(bytes, 0, 4));
    }

    [Fact]
    public async Task PreviewVoice_ValidArabicVoice_ShouldReturnWavAudio()
    {
        using var client = _factory.CreateClient();

        var response = await client.PostAsJsonAsync("/api/tts/preview", new
        {
            voiceId = "test_ar_voice"
        });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("audio/wav", response.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public async Task Synthesize_OutOfBoundsSpeed_ShouldReturnBadRequestProblemDetails()
    {
        using var client = _factory.CreateClient();

        var response = await client.PostAsJsonAsync("/api/tts/synthesize", new
        {
            text = "Hello.",
            voiceId = "test_en_voice",
            speed = 3.5
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public async Task Synthesize_UnknownVoice_ShouldReturnNotFoundProblemDetails()
    {
        using var client = _factory.CreateClient();

        var response = await client.PostAsJsonAsync("/api/tts/synthesize", new
        {
            text = "Hello.",
            voiceId = "does_not_exist",
            speed = 1.0
        });

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    public sealed class TtsApiFactory : WebApplicationFactory<Program>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.ConfigureServices(services =>
            {
                services.AddSingleton<ITtsEngine>(new StubTtsEngine());
            });
        }
    }

    private sealed class StubTtsEngine : ITtsEngine
    {
        private static readonly IReadOnlyList<VoiceInfo> Voices =
        [
            new("test_en_voice", "Test English", TtsEngineType.Kokoro, SupportedLanguage.En, "Female"),
            new("test_ar_voice", "Test Arabic", TtsEngineType.Piper, SupportedLanguage.Ar, "Male")
        ];

        public TtsEngineType EngineType => TtsEngineType.Kokoro;
        public bool IsAvailable => true;
        public IReadOnlyList<VoiceInfo> GetVoices() => Voices;

        public Task<Result<SynthesizedAudio>> SynthesizeAsync(SynthesisRequest request, CancellationToken ct)
        {
            var wav = WavEncoder.FromPcm16Mono(new byte[32], 22050);
            return Task.FromResult(Result.Success(new SynthesizedAudio(wav, "audio/wav", 22050)));
        }
    }
}
