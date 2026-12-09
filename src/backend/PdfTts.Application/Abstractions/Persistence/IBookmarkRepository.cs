using PdfTts.Domain.Entities;

namespace PdfTts.Application.Abstractions.Persistence;

public interface IBookmarkRepository
{
    Task AddAsync(Bookmark bookmark, CancellationToken ct);
    Task<Bookmark?> GetByIdAsync(Guid bookId, Guid bookmarkId, CancellationToken ct);
    Task<IReadOnlyList<Bookmark>> ListByBookIdAsync(Guid bookId, CancellationToken ct);
    void Remove(Bookmark bookmark);
    Task SaveChangesAsync(CancellationToken ct);
}
