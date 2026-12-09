using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using PdfTts.Application.DTOs;
using PdfTts.Domain.Enums;

namespace PdfTts.Api.IntegrationTests;

public sealed class LibraryEndpointsTests : IDisposable
{
    private readonly string _tempRoot = Path.Combine(Path.GetTempPath(), $"pdftts-api-test-{Guid.NewGuid():N}");
    private readonly TestApiFactory _factory;

    public LibraryEndpointsTests()
    {
        Directory.CreateDirectory(_tempRoot);
        _factory = new TestApiFactory(_tempRoot);
    }

    [Fact]
    public async Task UploadListGetStreamAndDeleteBook_EndToEnd_ShouldWork()
    {
        using var client = _factory.CreateClient();
        var pdfBytes = "%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF"u8.ToArray();

        using var form = new MultipartFormDataContent();
        var fileContent = new ByteArrayContent(pdfBytes);
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        form.Add(fileContent, "file", "مقدمة.pdf");
        form.Add(new StringContent("مقدمة ابن خلدون"), "title");
        form.Add(new StringContent("320"), "pageCount");
        form.Add(new StringContent("ar"), "language");

        // 1. Upload
        var uploadResponse = await client.PostAsync("/api/books", form);
        Assert.Equal(HttpStatusCode.Created, uploadResponse.StatusCode);

        var created = await uploadResponse.Content.ReadFromJsonAsync<BookDto>();
        Assert.NotNull(created);
        Assert.Equal("مقدمة ابن خلدون", created.Title);
        Assert.Equal(SupportedLanguage.Ar, created.DetectedLanguage);
        Assert.Equal(320, created.PageCount);

        // 2. List
        var list = await client.GetFromJsonAsync<List<BookDto>>("/api/books");
        Assert.NotNull(list);
        Assert.Contains(list, b => b.Id == created.Id);

        // 3. Get by ID
        var fetched = await client.GetFromJsonAsync<BookDto>($"/api/books/{created.Id}");
        Assert.NotNull(fetched);
        Assert.Equal(created.Id, fetched.Id);

        // 4. Stream PDF bytes with range support
        var fileResponse = await client.GetAsync($"/api/books/{created.Id}/file");
        Assert.Equal(HttpStatusCode.OK, fileResponse.StatusCode);
        Assert.Equal("application/pdf", fileResponse.Content.Headers.ContentType?.MediaType);
        Assert.Contains("bytes", fileResponse.Headers.AcceptRanges);
        var downloadedBytes = await fileResponse.Content.ReadAsByteArrayAsync();
        Assert.Equal(pdfBytes, downloadedBytes);

        // 5. Delete
        var deleteResponse = await client.DeleteAsync($"/api/books/{created.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteResponse.StatusCode);

        var afterDelete = await client.GetAsync($"/api/books/{created.Id}");
        Assert.Equal(HttpStatusCode.NotFound, afterDelete.StatusCode);
    }

    [Fact]
    public async Task UploadBook_WithInvalidMagicBytes_ShouldReturnBadRequestProblemDetails()
    {
        using var client = _factory.CreateClient();

        using var form = new MultipartFormDataContent();
        var fileContent = new ByteArrayContent("NOT-A-PDF"u8.ToArray());
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        form.Add(fileContent, "file", "fake.pdf");

        var response = await client.PostAsync("/api/books", form);

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
    }

    public void Dispose()
    {
        _factory.Dispose();
        if (Directory.Exists(_tempRoot))
        {
            try
            {
                Directory.Delete(_tempRoot, recursive: true);
            }
            catch (IOException)
            {
                // SQLite file handle may still be releasing on Windows
            }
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
