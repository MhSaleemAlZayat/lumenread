using Microsoft.EntityFrameworkCore;
using PdfTts.Domain.Entities;

namespace PdfTts.Infrastructure.Persistence;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<Book> Books => Set<Book>();
    public DbSet<ReadingProgress> ReadingProgresses => Set<ReadingProgress>();
    public DbSet<UserPreference> UserPreferences => Set<UserPreference>();
    public DbSet<Bookmark> Bookmarks => Set<Bookmark>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);
    }

    public async Task EnsureSchemaUpToDateAsync(CancellationToken ct = default)
    {
        await Database.EnsureCreatedAsync(ct);

        await Database.ExecuteSqlRawAsync(
            """
            CREATE TABLE IF NOT EXISTS "ReadingProgresses" (
                "BookId" TEXT NOT NULL CONSTRAINT "PK_ReadingProgresses" PRIMARY KEY,
                "PageNumber" INTEGER NOT NULL,
                "SentenceIndex" INTEGER NOT NULL,
                "PercentComplete" REAL NOT NULL,
                "PreferredVoiceId" TEXT NULL,
                "PreferredSpeed" REAL NULL,
                "UpdatedAtUtc" TEXT NOT NULL,
                CONSTRAINT "FK_ReadingProgresses_Books_BookId" FOREIGN KEY ("BookId") REFERENCES "Books" ("Id") ON DELETE CASCADE
            );
            """,
            ct);

        await Database.ExecuteSqlRawAsync(
            """
            CREATE TABLE IF NOT EXISTS "UserPreferences" (
                "Id" INTEGER NOT NULL CONSTRAINT "PK_UserPreferences" PRIMARY KEY,
                "UiLanguage" TEXT NOT NULL,
                "DefaultEnglishVoiceId" TEXT NULL,
                "DefaultArabicVoiceId" TEXT NULL,
                "DefaultSpeed" REAL NOT NULL,
                "ThemeMode" TEXT NOT NULL,
                "UpdatedAtUtc" TEXT NOT NULL
            );
            """,
            ct);

        await Database.ExecuteSqlRawAsync(
            """
            CREATE TABLE IF NOT EXISTS "Bookmarks" (
                "Id" TEXT NOT NULL CONSTRAINT "PK_Bookmarks" PRIMARY KEY,
                "BookId" TEXT NOT NULL,
                "PageNumber" INTEGER NOT NULL,
                "SentenceIndex" INTEGER NOT NULL,
                "TextSnippet" TEXT NOT NULL,
                "Kind" TEXT NOT NULL,
                "Color" TEXT NOT NULL,
                "Note" TEXT NULL,
                "CreatedAtUtc" TEXT NOT NULL,
                "UpdatedAtUtc" TEXT NOT NULL,
                CONSTRAINT "FK_Bookmarks_Books_BookId" FOREIGN KEY ("BookId") REFERENCES "Books" ("Id") ON DELETE CASCADE
            );
            """,
            ct);

        await Database.ExecuteSqlRawAsync(
            """
            CREATE INDEX IF NOT EXISTS "IX_Bookmarks_BookId_PageNumber_SentenceIndex"
            ON "Bookmarks" ("BookId", "PageNumber", "SentenceIndex");
            """,
            ct);
    }
}
