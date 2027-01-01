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

    [Fact]
    public async Task EnsureSchemaUpToDateAsync_ShouldUpgradeLegacyBooksTableWithMetadataColumns()
    {
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync();

        // Simulate legacy Books table created before Feature 10
        await using (var legacyCmd = connection.CreateCommand())
        {
            legacyCmd.CommandText =
                """
                CREATE TABLE "Books" (
                    "Id" TEXT NOT NULL CONSTRAINT "PK_Books" PRIMARY KEY,
                    "Title" TEXT NOT NULL,
                    "OriginalFileName" TEXT NOT NULL,
                    "StorageKey" TEXT NOT NULL,
                    "FileSizeBytes" INTEGER NOT NULL,
                    "PageCount" INTEGER NOT NULL,
                    "DetectedLanguage" TEXT NOT NULL,
                    "CreatedAtUtc" TEXT NOT NULL,
                    "LastOpenedAtUtc" TEXT NOT NULL
                );
                """;
            await legacyCmd.ExecuteNonQueryAsync();
        }

        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite(connection)
            .Options;

        await using var context = new AppDbContext(options);
        await context.EnsureSchemaUpToDateAsync();

        var repo = new BookRepository(context);
        var book = Book.Create(
            "Algorithms",
            "algo.pdf",
            "algo01.pdf",
            1024,
            500,
            SupportedLanguage.En,
            DateTimeOffset.UtcNow,
            new PdfTts.Domain.ValueObjects.BookMetadata(Category: "Algorithms", Author: "Sedgewick", Edition: "4th")).Value;

        await repo.AddAsync(book, CancellationToken.None);
        await repo.SaveChangesAsync(CancellationToken.None);

        var loaded = await repo.GetByIdAsync(book.Id, CancellationToken.None);
        Assert.NotNull(loaded);
        Assert.Equal("Algorithms", loaded.Category);
        Assert.Equal("Sedgewick", loaded.Author);
        Assert.Equal("4th", loaded.Edition);
    }
}
