using PdfTts.Domain.Entities;

namespace PdfTts.Application.Abstractions.Persistence;

public interface IProgressRepository
{
    Task<ReadingProgress?> GetByBookIdAsync(Guid bookId, CancellationToken ct);
    Task UpsertAsync(ReadingProgress progress, CancellationToken ct);
    Task SaveChangesAsync(CancellationToken ct);
}

public interface IPreferenceRepository
{
    Task<UserPreference?> GetAsync(CancellationToken ct);
    Task UpsertAsync(UserPreference preference, CancellationToken ct);
    Task SaveChangesAsync(CancellationToken ct);
}
