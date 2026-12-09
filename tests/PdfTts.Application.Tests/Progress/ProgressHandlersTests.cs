using PdfTts.Application.Abstractions.Persistence;
using PdfTts.Application.Features.Progress;
using PdfTts.Domain.Entities;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;

namespace PdfTts.Application.Tests.Progress;

public sealed class ProgressHandlersTests
{
    [Fact]
    public async Task SaveAndGetReadingProgress_WhenBookExists_ShouldPersistAndReturn()
    {
        var book = Book.Create("Test Book", "test.pdf", "k1.pdf", 500, 100, SupportedLanguage.En, DateTimeOffset.UtcNow).Value;
        var bookRepo = new FakeBookRepo([book]);
        var progressRepo = new FakeProgressRepo();

        var saveHandler = new SaveReadingProgressHandler(bookRepo, progressRepo, new SaveReadingProgressValidator());
        var getHandler = new GetReadingProgressHandler(bookRepo, progressRepo);

        var saved = await saveHandler.HandleAsync(
            new SaveReadingProgressCommand(book.Id, 12, 4, 12.0, "en_US-lessac-medium", 1.3),
            CancellationToken.None);

        Assert.True(saved.IsSuccess);
        Assert.Equal(12, saved.Value.PageNumber);
        Assert.Equal("en_US-lessac-medium", saved.Value.PreferredVoiceId);

        var loaded = await getHandler.HandleAsync(book.Id, CancellationToken.None);
        Assert.True(loaded.IsSuccess);
        Assert.Equal(12, loaded.Value.PageNumber);
        Assert.Equal(4, loaded.Value.SentenceIndex);
        Assert.Equal(1.3, loaded.Value.PreferredSpeed);
    }

    [Fact]
    public async Task SaveReadingProgress_WhenBookMissing_ShouldReturnBookNotFound()
    {
        var handler = new SaveReadingProgressHandler(
            new FakeBookRepo([]),
            new FakeProgressRepo(),
            new SaveReadingProgressValidator());

        var result = await handler.HandleAsync(
            new SaveReadingProgressCommand(Guid.NewGuid(), 1, 0, 0, null, 1.0),
            CancellationToken.None);

        Assert.True(result.IsFailure);
        Assert.Equal(BookErrors.NotFound, result.Error);
    }

    [Fact]
    public async Task SaveAndGetUserPreference_ShouldUpdateAndReturn()
    {
        var repo = new FakePreferenceRepo();
        var save = new SaveUserPreferenceHandler(repo, new SaveUserPreferenceValidator());
        var get = new GetUserPreferenceHandler(repo);

        var updated = await save.HandleAsync(
            new SaveUserPreferenceCommand(SupportedLanguage.Ar, "en_US-amy-medium", "ar_JO-clartts-medium", 1.4, ThemeMode.Sepia),
            CancellationToken.None);

        Assert.True(updated.IsSuccess);

        var loaded = await get.HandleAsync(CancellationToken.None);
        Assert.Equal(SupportedLanguage.Ar, loaded.UiLanguage);
        Assert.Equal(ThemeMode.Sepia, loaded.ThemeMode);
        Assert.Equal(1.4, loaded.DefaultSpeed);
    }

    private sealed class FakeBookRepo(List<Book> books) : IBookRepository
    {
        public Task AddAsync(Book book, CancellationToken ct) { books.Add(book); return Task.CompletedTask; }
        public Task<Book?> GetByIdAsync(Guid id, CancellationToken ct) => Task.FromResult(books.FirstOrDefault(b => b.Id == id));
        public Task<IReadOnlyList<Book>> ListAllAsync(CancellationToken ct) => Task.FromResult<IReadOnlyList<Book>>(books);
        public void Remove(Book book) => books.Remove(book);
        public Task SaveChangesAsync(CancellationToken ct) => Task.CompletedTask;
    }

    private sealed class FakeProgressRepo : IProgressRepository
    {
        private readonly Dictionary<Guid, ReadingProgress> _store = [];
        public Task<ReadingProgress?> GetByBookIdAsync(Guid bookId, CancellationToken ct) =>
            Task.FromResult(_store.TryGetValue(bookId, out var p) ? p : null);
        public Task UpsertAsync(ReadingProgress progress, CancellationToken ct) { _store[progress.BookId] = progress; return Task.CompletedTask; }
        public Task SaveChangesAsync(CancellationToken ct) => Task.CompletedTask;
    }

    private sealed class FakePreferenceRepo : IPreferenceRepository
    {
        private UserPreference? _pref;
        public Task<UserPreference?> GetAsync(CancellationToken ct) => Task.FromResult(_pref);
        public Task UpsertAsync(UserPreference preference, CancellationToken ct) { _pref = preference; return Task.CompletedTask; }
        public Task SaveChangesAsync(CancellationToken ct) => Task.CompletedTask;
    }
}
