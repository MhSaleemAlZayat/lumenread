using PdfTts.Application.Abstractions.Persistence;
using PdfTts.Application.Features.Bookmarks;
using PdfTts.Domain.Entities;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;

namespace PdfTts.Application.Tests.Bookmarks;

public sealed class BookmarkHandlersTests
{
    [Fact]
    public async Task CreateListUpdateAndDeleteBookmark_ShouldWorkEndToEnd()
    {
        var book = Book.Create("OS Concepts", "os.pdf", "k1.pdf", 1024, 500, SupportedLanguage.En, DateTimeOffset.UtcNow).Value;
        var bookRepo = new FakeBookRepo([book]);
        var bookmarkRepo = new FakeBookmarkRepo();

        var create = new CreateBookmarkHandler(bookRepo, bookmarkRepo, new CreateBookmarkValidator());
        var list = new ListBookmarksHandler(bookRepo, bookmarkRepo);
        var update = new UpdateBookmarkHandler(bookmarkRepo, new UpdateBookmarkValidator());
        var delete = new DeleteBookmarkHandler(bookmarkRepo);

        var c1 = await create.HandleAsync(
            new CreateBookmarkCommand(book.Id, 10, 2, "Second item.", BookmarkKind.Bookmark, null, null),
            CancellationToken.None);
        var c2 = await create.HandleAsync(
            new CreateBookmarkCommand(book.Id, 3, 1, "First item.", BookmarkKind.Highlight, "amber", "Key concept"),
            CancellationToken.None);

        Assert.True(c1.IsSuccess);
        Assert.True(c2.IsSuccess);

        var listed = await list.HandleAsync(book.Id, CancellationToken.None);
        Assert.True(listed.IsSuccess);
        Assert.Equal(2, listed.Value.Count);
        Assert.Equal(3, listed.Value[0].PageNumber); // ordered by page ascending
        Assert.Equal(10, listed.Value[1].PageNumber);

        var updated = await update.HandleAsync(
            new UpdateBookmarkCommand(book.Id, c1.Value.Id, "Remember this", "rose"),
            CancellationToken.None);
        Assert.True(updated.IsSuccess);
        Assert.Equal("Remember this", updated.Value.Note);
        Assert.Equal("rose", updated.Value.Color);

        var deleted = await delete.HandleAsync(book.Id, c1.Value.Id, CancellationToken.None);
        Assert.True(deleted.IsSuccess);
        Assert.Single((await list.HandleAsync(book.Id, CancellationToken.None)).Value);
    }

    [Fact]
    public async Task CreateBookmark_WhenBookMissing_ShouldReturnBookNotFound()
    {
        var handler = new CreateBookmarkHandler(
            new FakeBookRepo([]),
            new FakeBookmarkRepo(),
            new CreateBookmarkValidator());

        var result = await handler.HandleAsync(
            new CreateBookmarkCommand(Guid.NewGuid(), 1, 0, "Snippet", BookmarkKind.Bookmark, null, null),
            CancellationToken.None);

        Assert.True(result.IsFailure);
        Assert.Equal(BookErrors.NotFound, result.Error);
    }

    private sealed class FakeBookRepo(List<Book> books) : IBookRepository
    {
        public Task AddAsync(Book book, CancellationToken ct) { books.Add(book); return Task.CompletedTask; }
        public Task<Book?> GetByIdAsync(Guid id, CancellationToken ct) => Task.FromResult(books.FirstOrDefault(b => b.Id == id));
        public Task<IReadOnlyList<Book>> ListAllAsync(CancellationToken ct) => Task.FromResult<IReadOnlyList<Book>>(books);
        public void Remove(Book book) => books.Remove(book);
        public Task SaveChangesAsync(CancellationToken ct) => Task.CompletedTask;
    }

    private sealed class FakeBookmarkRepo : IBookmarkRepository
    {
        private readonly List<Bookmark> _items = [];
        public Task AddAsync(Bookmark bookmark, CancellationToken ct) { _items.Add(bookmark); return Task.CompletedTask; }
        public Task<Bookmark?> GetByIdAsync(Guid bookId, Guid bookmarkId, CancellationToken ct) =>
            Task.FromResult(_items.FirstOrDefault(b => b.BookId == bookId && b.Id == bookmarkId));
        public Task<IReadOnlyList<Bookmark>> ListByBookIdAsync(Guid bookId, CancellationToken ct) =>
            Task.FromResult<IReadOnlyList<Bookmark>>(_items.Where(b => b.BookId == bookId).ToList());
        public void Remove(Bookmark bookmark) => _items.Remove(bookmark);
        public Task SaveChangesAsync(CancellationToken ct) => Task.CompletedTask;
    }
}
