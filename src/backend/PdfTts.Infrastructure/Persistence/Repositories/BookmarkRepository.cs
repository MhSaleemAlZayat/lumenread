using Microsoft.EntityFrameworkCore;
using PdfTts.Application.Abstractions.Persistence;
using PdfTts.Domain.Entities;

namespace PdfTts.Infrastructure.Persistence.Repositories;

public sealed class BookmarkRepository(AppDbContext dbContext) : IBookmarkRepository
{
    public async Task AddAsync(Bookmark bookmark, CancellationToken ct)
    {
        await dbContext.Bookmarks.AddAsync(bookmark, ct);
    }

    public Task<Bookmark?> GetByIdAsync(Guid bookId, Guid bookmarkId, CancellationToken ct) =>
        dbContext.Bookmarks.FirstOrDefaultAsync(b => b.BookId == bookId && b.Id == bookmarkId, ct);

    public async Task<IReadOnlyList<Bookmark>> ListByBookIdAsync(Guid bookId, CancellationToken ct) =>
        await dbContext.Bookmarks
            .AsNoTracking()
            .Where(b => b.BookId == bookId)
            .ToListAsync(ct);

    public void Remove(Bookmark bookmark) =>
        dbContext.Bookmarks.Remove(bookmark);

    public Task SaveChangesAsync(CancellationToken ct) =>
        dbContext.SaveChangesAsync(ct);
}
