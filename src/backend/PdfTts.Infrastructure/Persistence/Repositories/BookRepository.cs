using Microsoft.EntityFrameworkCore;
using PdfTts.Application.Abstractions.Persistence;
using PdfTts.Domain.Entities;

namespace PdfTts.Infrastructure.Persistence.Repositories;

public sealed class BookRepository(AppDbContext dbContext) : IBookRepository
{
    public async Task AddAsync(Book book, CancellationToken ct)
    {
        await dbContext.Books.AddAsync(book, ct);
    }

    public Task<Book?> GetByIdAsync(Guid id, CancellationToken ct)
    {
        return dbContext.Books.FirstOrDefaultAsync(b => b.Id == id, ct);
    }

    public async Task<IReadOnlyList<Book>> ListAllAsync(CancellationToken ct)
    {
        return await dbContext.Books
            .AsNoTracking()
            .ToListAsync(ct);
    }

    public void Remove(Book book)
    {
        dbContext.Books.Remove(book);
    }

    public Task SaveChangesAsync(CancellationToken ct)
    {
        return dbContext.SaveChangesAsync(ct);
    }
}
