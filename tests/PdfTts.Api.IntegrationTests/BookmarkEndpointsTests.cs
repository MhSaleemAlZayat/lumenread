using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using PdfTts.Application.DTOs;
using PdfTts.Domain.Enums;

namespace PdfTts.Api.IntegrationTests;

public sealed class BookmarkEndpointsTests : IDisposable
{
    private readonly string _tempRoot = Path.Combine(Path.GetTempPath(), $"pdftts-bookmarks-test-{Guid.NewGuid():N}");
    private readonly TestApiFactory _factory;

    public BookmarkEndpointsTests()
    {
        Directory.CreateDirectory(_tempRoot);
        _factory = new TestApiFactory(_tempRoot);
    }

    [Fact]
    public async Task CreateListUpdateAndDeleteBookmarks_EndToEnd_ShouldPersistInSqlite()
    {
        using var client = _factory.CreateClient();

        // 1. Upload book
        using var form = new MultipartFormDataContent();
        var fileContent = new ByteArrayContent("%PDF-1.7\n%%EOF"u8.ToArray());
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("application/pdf");
        form.Add(fileContent, "file", "notes-book.pdf");
        var uploadRes = await client.PostAsync("/api/books", form);
        var book = await uploadRes.Content.ReadFromJsonAsync<BookDto>();
        Assert.NotNull(book);

        // 2. Create Highlight & Bookmark
        var createRes = await client.PostAsJsonAsync($"/api/books/{book.Id}/bookmarks", new
        {
            pageNumber = 4,
            sentenceIndex = 2,
            textSnippet = "Key definition for review.",
            kind = BookmarkKind.Highlight,
            color = "emerald",
            note = "ملاحظة مهمة"
        });
        Assert.Equal(HttpStatusCode.Created, createRes.StatusCode);
        var created = await createRes.Content.ReadFromJsonAsync<BookmarkDto>();
        Assert.NotNull(created);
        Assert.Equal("ملاحظة مهمة", created.Note);

        // 3. List
        var listed = await client.GetFromJsonAsync<List<BookmarkDto>>($"/api/books/{book.Id}/bookmarks");
        Assert.NotNull(listed);
        Assert.Single(listed);

        // 4. Patch note & color
        var patchRes = await client.PatchAsJsonAsync($"/api/books/{book.Id}/bookmarks/{created.Id}", new
        {
            note = "Updated note",
            color = "sky"
        });
        Assert.Equal(HttpStatusCode.OK, patchRes.StatusCode);
        var updated = await patchRes.Content.ReadFromJsonAsync<BookmarkDto>();
        Assert.NotNull(updated);
        Assert.Equal("Updated note", updated.Note);
        Assert.Equal("sky", updated.Color);

        // 5. Delete
        var deleteRes = await client.DeleteAsync($"/api/books/{book.Id}/bookmarks/{created.Id}");
        Assert.Equal(HttpStatusCode.NoContent, deleteRes.StatusCode);

        var afterDelete = await client.GetFromJsonAsync<List<BookmarkDto>>($"/api/books/{book.Id}/bookmarks");
        Assert.NotNull(afterDelete);
        Assert.Empty(afterDelete);
    }

    [Fact]
    public async Task CreateBookmark_WithEmptySnippet_ShouldReturnBadRequestProblemDetails()
    {
        using var client = _factory.CreateClient();

        var response = await client.PostAsJsonAsync($"/api/books/{Guid.NewGuid()}/bookmarks", new
        {
            pageNumber = 1,
            sentenceIndex = 0,
            textSnippet = "   ",
            kind = BookmarkKind.Bookmark
        });

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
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
