using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using PdfTts.Application.DTOs;
using PdfTts.Domain.Enums;

namespace PdfTts.Api.IntegrationTests;

public sealed class ProgressEndpointsTests : IDisposable
{
    private readonly string _tempRoot = Path.Combine(Path.GetTempPath(), $"pdftts-progress-test-{Guid.NewGuid():N}");
    private readonly TestApiFactory _factory;

    public ProgressEndpointsTests()
    {
        Directory.CreateDirectory(_tempRoot);
        _factory = new TestApiFactory(_tempRoot);
    }

    [Fact]
    public async Task SaveAndLoadReadingProgress_EndToEnd_ShouldPersistInSqlite()
    {
        using var client = _factory.CreateClient();

        // 1. Upload a book
        using var form = new MultipartFormDataContent();
        var fileContent = new ByteArrayContent("%PDF-1.7\n%%EOF"u8.ToArray());
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        form.Add(fileContent, "file", "book.pdf");
        var uploadRes = await client.PostAsync("/api/books", form);
        var book = await uploadRes.Content.ReadFromJsonAsync<BookDto>();
        Assert.NotNull(book);

        // 2. Default progress before first save
        var initial = await client.GetFromJsonAsync<ReadingProgressDto>($"/api/books/{book.Id}/progress");
        Assert.NotNull(initial);
        Assert.Equal(1, initial.PageNumber);
        Assert.Equal(0, initial.SentenceIndex);

        // 3. Save progress + per-book voice & speed
        var putRes = await client.PutAsJsonAsync($"/api/books/{book.Id}/progress", new
        {
            pageNumber = 14,
            sentenceIndex = 6,
            percentComplete = 42.5,
            preferredVoiceId = "en_US-lessac-medium",
            preferredSpeed = 1.4
        });
        Assert.Equal(HttpStatusCode.OK, putRes.StatusCode);

        // 4. Reload and verify persisted
        var reloaded = await client.GetFromJsonAsync<ReadingProgressDto>($"/api/books/{book.Id}/progress");
        Assert.NotNull(reloaded);
        Assert.Equal(14, reloaded.PageNumber);
        Assert.Equal(6, reloaded.SentenceIndex);
        Assert.Equal("en_US-lessac-medium", reloaded.PreferredVoiceId);
        Assert.Equal(1.4, reloaded.PreferredSpeed);

        // 5. Invalid speed rejected with 400 ProblemDetails
        var invalidRes = await client.PutAsJsonAsync($"/api/books/{book.Id}/progress", new
        {
            pageNumber = 14,
            sentenceIndex = 6,
            percentComplete = 42.5,
            preferredVoiceId = "en_US-lessac-medium",
            preferredSpeed = 4.0
        });
        Assert.Equal(HttpStatusCode.BadRequest, invalidRes.StatusCode);
        Assert.Equal("application/problem+json", invalidRes.Content.Headers.ContentType?.MediaType);
    }

    [Fact]
    public async Task SaveAndLoadUserPreferences_EndToEnd_ShouldPersist()
    {
        using var client = _factory.CreateClient();

        var putRes = await client.PutAsJsonAsync("/api/preferences", new
        {
            uiLanguage = SupportedLanguage.Ar,
            defaultEnglishVoiceId = "en_US-amy-medium",
            defaultArabicVoiceId = "ar_JO-clartts-medium",
            defaultSpeed = 1.2,
            themeMode = ThemeMode.Dark
        });
        Assert.Equal(HttpStatusCode.OK, putRes.StatusCode);

        var loaded = await client.GetFromJsonAsync<UserPreferenceDto>("/api/preferences");
        Assert.NotNull(loaded);
        Assert.Equal(SupportedLanguage.Ar, loaded.UiLanguage);
        Assert.Equal("en_US-amy-medium", loaded.DefaultEnglishVoiceId);
        Assert.Equal("ar_JO-clartts-medium", loaded.DefaultArabicVoiceId);
        Assert.Equal(1.2, loaded.DefaultSpeed);
        Assert.Equal(ThemeMode.Dark, loaded.ThemeMode);
    }

    public void Dispose()
    {
        _factory.Dispose();
        if (Directory.Exists(_tempRoot))
        {
            try { Directory.Delete(_tempRoot, recursive: true); } catch (IOException) { }
        }
    }

    private sealed class TestApiFactory(string tempRoot) : WebApplicationFactory<Program>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.ConfigureAppConfiguration((_, config) =>
            {
                config.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["ConnectionStrings:DefaultConnection"] = $"Data Source={Path.Combine(tempRoot, "test.db")};Pooling=False",
                    ["Storage:RootPath"] = Path.Combine(tempRoot, "storage")
                });
            });
        }
    }
}
