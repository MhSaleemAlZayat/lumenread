using PdfTts.Domain.Common;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;

namespace PdfTts.Domain.Entities;

public sealed class Book
{
    public const long MaxFileSizeBytes = 150L * 1024 * 1024; // 150 MB

    private Book()
    {
        // Required by EF Core
        Title = string.Empty;
        OriginalFileName = string.Empty;
        StorageKey = string.Empty;
    }

    private Book(
        Guid id,
        string title,
        string originalFileName,
        string storageKey,
        long fileSizeBytes,
        int pageCount,
        SupportedLanguage detectedLanguage,
        DateTimeOffset createdAtUtc)
    {
        Id = id;
        Title = title;
        OriginalFileName = originalFileName;
        StorageKey = storageKey;
        FileSizeBytes = fileSizeBytes;
        PageCount = pageCount;
        DetectedLanguage = detectedLanguage;
        CreatedAtUtc = createdAtUtc;
        LastOpenedAtUtc = createdAtUtc;
    }

    public Guid Id { get; private set; }
    public string Title { get; private set; }
    public string OriginalFileName { get; private set; }
    public string StorageKey { get; private set; }
    public long FileSizeBytes { get; private set; }
    public int PageCount { get; private set; }
    public SupportedLanguage DetectedLanguage { get; private set; }
    public DateTimeOffset CreatedAtUtc { get; private set; }
    public DateTimeOffset LastOpenedAtUtc { get; private set; }

    public static Result<Book> Create(
        string title,
        string originalFileName,
        string storageKey,
        long fileSizeBytes,
        int pageCount,
        SupportedLanguage detectedLanguage,
        DateTimeOffset utcNow)
    {
        var trimmedTitle = title?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(trimmedTitle))
        {
            return Result.Failure<Book>(BookErrors.InvalidTitle);
        }

        var trimmedFileName = originalFileName?.Trim() ?? string.Empty;
        if (!trimmedFileName.EndsWith(".pdf", StringComparison.OrdinalIgnoreCase))
        {
            return Result.Failure<Book>(BookErrors.InvalidExtension);
        }

        if (string.IsNullOrWhiteSpace(storageKey))
        {
            return Result.Failure<Book>(BookErrors.InvalidStorageKey);
        }

        if (fileSizeBytes <= 0)
        {
            return Result.Failure<Book>(BookErrors.EmptyFile);
        }

        if (fileSizeBytes > MaxFileSizeBytes)
        {
            return Result.Failure<Book>(BookErrors.FileTooLarge);
        }

        if (pageCount < 0)
        {
            return Result.Failure<Book>(BookErrors.InvalidPageCount);
        }

        var book = new Book(
            Guid.NewGuid(),
            trimmedTitle,
            trimmedFileName,
            storageKey.Trim(),
            fileSizeBytes,
            pageCount,
            detectedLanguage,
            utcNow);

        return Result.Success(book);
    }

    public void MarkOpened(DateTimeOffset utcNow)
    {
        LastOpenedAtUtc = utcNow;
    }
}
