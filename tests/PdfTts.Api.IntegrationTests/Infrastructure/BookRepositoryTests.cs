using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using PdfTts.Domain.Entities;
using PdfTts.Domain.Enums;
using PdfTts.Infrastructure.Persistence;
using PdfTts.Infrastructure.Persistence.Repositories;

namespace PdfTts.Api.IntegrationTests.Infrastructure;

public sealed class BookRepositoryTests
{
    [Fact]
    public async Task AddGetListAndRemove_WithEnglishAndArabicBooks_ShouldPersistInSqlite()
    {
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync();

        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite(connection)
            .Options;

        await using var context = new AppDbContext(options);
        await context.Database.EnsureCreatedAsync();

        var repo = new BookRepository(context);
        var now = DateTimeOffset.UtcNow;

        var englishBook = Book.Create("Clean Code", "clean-code.pdf", "en01.pdf", 2048, 464, SupportedLanguage.En, now).Value;
        var arabicBook = Book.Create("البداية والنهاية", "albidaya.pdf", "ar01.pdf", 4096, 800, SupportedLanguage.Ar, now).Value;

        await repo.AddAsync(englishBook, CancellationToken.None);
        await repo.AddAsync(arabicBook, CancellationToken.None);
        await repo.SaveChangesAsync(CancellationToken.None);

        var fetchedArabic = await repo.GetByIdAsync(arabicBook.Id, CancellationToken.None);
        Assert.NotNull(fetchedArabic);
        Assert.Equal("البداية والنهاية", fetchedArabic.Title);
        Assert.Equal(SupportedLanguage.Ar, fetchedArabic.DetectedLanguage);

        var all = await repo.ListAllAsync(CancellationToken.None);
        Assert.Equal(2, all.Count);

        repo.Remove(englishBook);
        await repo.SaveChangesAsync(CancellationToken.None);

        Assert.Null(await repo.GetByIdAsync(englishBook.Id, CancellationToken.None));
        Assert.Single(await repo.ListAllAsync(CancellationToken.None));
    }
}
