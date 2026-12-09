using Microsoft.EntityFrameworkCore;
using PdfTts.Application.Abstractions.Persistence;
using PdfTts.Domain.Entities;

namespace PdfTts.Infrastructure.Persistence.Repositories;

public sealed class ProgressRepository(AppDbContext dbContext) : IProgressRepository
{
    public Task<ReadingProgress?> GetByBookIdAsync(Guid bookId, CancellationToken ct) =>
        dbContext.ReadingProgresses.FirstOrDefaultAsync(p => p.BookId == bookId, ct);

    public async Task UpsertAsync(ReadingProgress progress, CancellationToken ct)
    {
        var entry = dbContext.Entry(progress);
        if (entry.State == EntityState.Detached)
        {
            var exists = await dbContext.ReadingProgresses.AnyAsync(p => p.BookId == progress.BookId, ct);
            if (exists)
            {
                dbContext.ReadingProgresses.Update(progress);
            }
            else
            {
                await dbContext.ReadingProgresses.AddAsync(progress, ct);
            }
        }
    }

    public Task SaveChangesAsync(CancellationToken ct) =>
        dbContext.SaveChangesAsync(ct);
}

public sealed class PreferenceRepository(AppDbContext dbContext) : IPreferenceRepository
{
    public Task<UserPreference?> GetAsync(CancellationToken ct) =>
        dbContext.UserPreferences.FirstOrDefaultAsync(p => p.Id == UserPreference.SingletonId, ct);

    public async Task UpsertAsync(UserPreference preference, CancellationToken ct)
    {
        var entry = dbContext.Entry(preference);
        if (entry.State == EntityState.Detached)
        {
            var exists = await dbContext.UserPreferences.AnyAsync(p => p.Id == preference.Id, ct);
            if (exists)
            {
                dbContext.UserPreferences.Update(preference);
            }
            else
            {
                await dbContext.UserPreferences.AddAsync(preference, ct);
            }
        }
    }

    public Task SaveChangesAsync(CancellationToken ct) =>
        dbContext.SaveChangesAsync(ct);
}
