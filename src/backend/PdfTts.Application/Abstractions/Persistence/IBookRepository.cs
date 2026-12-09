using PdfTts.Domain.Entities;

namespace PdfTts.Application.Abstractions.Persistence;

public interface IBookRepository
{
    Task AddAsync(Book book, CancellationToken ct);
    Task<Book?> GetByIdAsync(Guid id, CancellationToken ct);
    Task<IReadOnlyList<Book>> ListAllAsync(CancellationToken ct);
    void Remove(Book book);
    Task SaveChangesAsync(CancellationToken ct);
}
