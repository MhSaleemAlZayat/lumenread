using Microsoft.Extensions.Logging.Abstractions;
using PdfTts.Application.Abstractions.Observability;
using PdfTts.Application.Abstractions.Persistence;
using PdfTts.Application.Abstractions.Storage;
using PdfTts.Application.Features.Library;
using PdfTts.Domain.Entities;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;
using PdfTts.Domain.ValueObjects;

namespace PdfTts.Application.Tests.Library;

public sealed class LibraryHandlersTests
{
    [Fact]
    public async Task UploadBook_WithValidPdf_ShouldPersistAndRecordMetric()
    {
        var repo = new InMemoryBookRepository();
        var storage = new InMemoryFileStorage();
        var metrics = new FakeMetrics();
        var handler = new UploadBookHandler(
            repo,
            storage,
            new UploadBookValidator(),
            metrics,
            NullLogger<UploadBookHandler>.Instance);

        using var stream = new MemoryStream("%PDF-1.7\nbody"u8.ToArray());
        var command = new UploadBookCommand(null, "رواية عربية.pdf", stream.Length, 42, SupportedLanguage.Ar, stream);

        var result = await handler.HandleAsync(command, CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.Equal("رواية عربية", result.Value.Title);
        Assert.Equal(SupportedLanguage.Ar, result.Value.DetectedLanguage);
        Assert.Equal(1, metrics.BooksUploaded);
        Assert.Single(repo.Books);
        Assert.Single(storage.Files);
    }

    [Fact]
    public async Task UploadBook_WithInvalidMagicBytes_ShouldRejectAndNotSaveFile()
    {
        var repo = new InMemoryBookRepository();
        var storage = new InMemoryFileStorage();
        var metrics = new FakeMetrics();
        var handler = new UploadBookHandler(
            repo,
            storage,
            new UploadBookValidator(),
            metrics,
            NullLogger<UploadBookHandler>.Instance);

        using var stream = new MemoryStream("NOT-A-PDF"u8.ToArray());
        var command = new UploadBookCommand("Fake", "fake.pdf", stream.Length, 1, SupportedLanguage.En, stream);

        var result = await handler.HandleAsync(command, CancellationToken.None);

        Assert.True(result.IsFailure);
        Assert.Equal(BookErrors.InvalidMagicBytes, result.Error);
        Assert.Empty(repo.Books);
        Assert.Empty(storage.Files);
    }

    [Fact]
    public async Task UploadBook_WithOversizedFile_ShouldFailValidation()
    {
        var repo = new InMemoryBookRepository();
        var storage = new InMemoryFileStorage();
        var handler = new UploadBookHandler(
            repo,
            storage,
            new UploadBookValidator(),
            new FakeMetrics(),
            NullLogger<UploadBookHandler>.Instance);

        using var stream = new MemoryStream("%PDF-1.7"u8.ToArray());
        var command = new UploadBookCommand(
            "Too Big",
            "big.pdf",
            Book.MaxFileSizeBytes + 1,
            500,
            SupportedLanguage.En,
            stream);

        var result = await handler.HandleAsync(command, CancellationToken.None);

        Assert.True(result.IsFailure);
        Assert.Equal(BookErrors.FileTooLarge.Code, result.Error.Code);
        Assert.Empty(storage.Files);
    }

    [Fact]
    public async Task DeleteBook_WhenBookExists_ShouldRemoveFromRepoAndStorage()
    {
        var repo = new InMemoryBookRepository();
        var storage = new InMemoryFileStorage();
        var key = await storage.SavePdfAsync(new MemoryStream("%PDF-1.7"u8.ToArray()), CancellationToken.None);
        var book = Book.Create("Test", "test.pdf", key, 100, 5, SupportedLanguage.En, DateTimeOffset.UtcNow).Value;
        await repo.AddAsync(book, CancellationToken.None);

        var handler = new DeleteBookHandler(repo, storage, NullLogger<DeleteBookHandler>.Instance);
        var result = await handler.HandleAsync(book.Id, CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.Empty(repo.Books);
        Assert.Empty(storage.Files);
    }

    [Fact]
    public async Task DeleteBook_WhenMissing_ShouldReturnNotFound()
    {
        var handler = new DeleteBookHandler(
            new InMemoryBookRepository(),
            new InMemoryFileStorage(),
            NullLogger<DeleteBookHandler>.Instance);

        var result = await handler.HandleAsync(Guid.NewGuid(), CancellationToken.None);

        Assert.True(result.IsFailure);
        Assert.Equal(BookErrors.NotFound, result.Error);
    }

    [Fact]
    public async Task UploadBook_WithOptionalMetadata_ShouldPersistMetadata()
    {
        var repo = new InMemoryBookRepository();
        var storage = new InMemoryFileStorage();
        var handler = new UploadBookHandler(
            repo,
            storage,
            new UploadBookValidator(),
            new FakeMetrics(),
            NullLogger<UploadBookHandler>.Instance);

        using var stream = new MemoryStream("%PDF-1.7\nbody"u8.ToArray());
        var command = new UploadBookCommand(
            "Meditations",
            "meditations.pdf",
            stream.Length,
            190,
            SupportedLanguage.En,
            stream,
            new BookMetadata(Category: "Philosophy", Author: "Marcus Aurelius", PublishedDate: "180", Edition: "Annotated"));

        var result = await handler.HandleAsync(command, CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.Equal("Philosophy", result.Value.Category);
        Assert.Equal("Marcus Aurelius", result.Value.Author);
        Assert.Equal("180", result.Value.PublishedDate);
        Assert.Equal("Annotated", result.Value.Edition);
    }

    [Fact]
    public async Task UpdateBookMetadata_WhenBookExists_ShouldUpdateFields()
    {
        var repo = new InMemoryBookRepository();
        var book = Book.Create("Original", "orig.pdf", "k1.pdf", 500, 10, SupportedLanguage.En, DateTimeOffset.UtcNow).Value;
        await repo.AddAsync(book, CancellationToken.None);

        var handler = new UpdateBookMetadataHandler(
            repo,
            new UpdateBookMetadataValidator(),
            NullLogger<UpdateBookMetadataHandler>.Instance);

        var result = await handler.HandleAsync(
            new UpdateBookMetadataCommand(
                book.Id,
                "Updated Title",
                SupportedLanguage.Ar,
                120,
                new BookMetadata(Category: "Medical", Author: "Dr. Ali", Publisher: "Dar Al-Ilm", Edition: "2nd Edition")),
            CancellationToken.None);

        Assert.True(result.IsSuccess);
        Assert.Equal("Updated Title", result.Value.Title);
        Assert.Equal(SupportedLanguage.Ar, result.Value.DetectedLanguage);
        Assert.Equal(120, result.Value.PageCount);
        Assert.Equal("Medical", result.Value.Category);
        Assert.Equal("Dr. Ali", result.Value.Author);
        Assert.Equal("Dar Al-Ilm", result.Value.Publisher);
        Assert.Equal("2nd Edition", result.Value.Edition);
    }

    [Fact]
    public async Task UpdateBookMetadata_WhenBookMissing_ShouldReturnNotFound()
    {
        var handler = new UpdateBookMetadataHandler(
            new InMemoryBookRepository(),
            new UpdateBookMetadataValidator(),
            NullLogger<UpdateBookMetadataHandler>.Instance);

        var result = await handler.HandleAsync(
            new UpdateBookMetadataCommand(Guid.NewGuid(), "Title", SupportedLanguage.En, 5, null),
            CancellationToken.None);

        Assert.True(result.IsFailure);
        Assert.Equal(BookErrors.NotFound, result.Error);
    }

    private sealed class InMemoryBookRepository : IBookRepository
    {
        public List<Book> Books { get; } = [];
        public Task AddAsync(Book book, CancellationToken ct) { Books.Add(book); return Task.CompletedTask; }
        public Task<Book?> GetByIdAsync(Guid id, CancellationToken ct) => Task.FromResult(Books.FirstOrDefault(b => b.Id == id));
        public Task<IReadOnlyList<Book>> ListAllAsync(CancellationToken ct) => Task.FromResult<IReadOnlyList<Book>>(Books.ToList());
        public void Remove(Book book) => Books.Remove(book);
        public Task SaveChangesAsync(CancellationToken ct) => Task.CompletedTask;
    }

    private sealed class InMemoryFileStorage : IFileStorageService
    {
        public Dictionary<string, byte[]> Files { get; } = [];
        public async Task<string> SavePdfAsync(Stream content, CancellationToken ct)
        {
            var key = $"{Guid.NewGuid():N}.pdf";
            using var ms = new MemoryStream();
            await content.CopyToAsync(ms, ct);
            Files[key] = ms.ToArray();
            return key;
        }
        public Task<Stream?> OpenReadAsync(string storageKey, CancellationToken ct) =>
            Task.FromResult<Stream?>(Files.TryGetValue(storageKey, out var bytes) ? new MemoryStream(bytes) : null);
        public Task DeleteAsync(string storageKey, CancellationToken ct) { Files.Remove(storageKey); return Task.CompletedTask; }
    }

    private sealed class FakeMetrics : IAppMetrics
    {
        public int BooksUploaded { get; private set; }
        public void RecordTtsSynthesis(string engine, string language, bool cacheHit, double durationMs) { }
        public void RecordTtsError(string engine, string errorType) { }
        public void RecordCacheHit() { }
        public void RecordCacheMiss() { }
        public void RecordBookUploaded() => BooksUploaded++;
        public void RecordUnhandledException(string exceptionType) { }
    }
}
