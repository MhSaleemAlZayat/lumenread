using PdfTts.Domain.Common;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;
using PdfTts.Domain.ValueObjects;

namespace PdfTts.Domain.Entities;

public sealed class Book
{
    public const long MaxFileSizeBytes = 150L * 1024 * 1024; // 150 MB
    public const int MaxTitleLength = 500;
    public const int MaxCategoryLength = 100;
    public const int MaxAuthorLength = 300;
    public const int MaxPublisherLength = 200;
    public const int MaxPublishedDateLength = 50;
    public const int MaxEditionLength = 100;
    public const int MaxIsbnLength = 40;
    public const int MaxDescriptionLength = 2000;
    public const int MaxTagsLength = 500;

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
        DateTimeOffset createdAtUtc,
        BookMetadata? metadata)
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
        ApplyMetadata(metadata);
    }

    public Guid Id { get; private set; }
    public string Title { get; private set; }
    public string OriginalFileName { get; private set; }
    public string StorageKey { get; private set; }
    public long FileSizeBytes { get; private set; }
    public int PageCount { get; private set; }
    public SupportedLanguage DetectedLanguage { get; private set; }
    public string? Category { get; private set; }
    public string? Author { get; private set; }
    public string? Publisher { get; private set; }
    public string? PublishedDate { get; private set; }
    public string? Edition { get; private set; }
    public string? Isbn { get; private set; }
    public string? Description { get; private set; }
    public string? Tags { get; private set; }
    public DateTimeOffset CreatedAtUtc { get; private set; }
    public DateTimeOffset LastOpenedAtUtc { get; private set; }

    public static Result<Book> Create(
        string title,
        string originalFileName,
        string storageKey,
        long fileSizeBytes,
        int pageCount,
        SupportedLanguage detectedLanguage,
        DateTimeOffset utcNow,
        BookMetadata? metadata = null)
    {
        var trimmedTitle = title?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(trimmedTitle))
        {
            return Result.Failure<Book>(BookErrors.InvalidTitle);
        }

        if (trimmedTitle.Length > MaxTitleLength)
        {
            return Result.Failure<Book>(BookErrors.MetadataFieldTooLong(nameof(Title), MaxTitleLength));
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

        var metadataError = ValidateMetadata(metadata);
        if (metadataError is not null)
        {
            return Result.Failure<Book>(metadataError);
        }

        var book = new Book(
            Guid.NewGuid(),
            trimmedTitle,
            trimmedFileName,
            storageKey.Trim(),
            fileSizeBytes,
            pageCount,
            detectedLanguage,
            utcNow,
            metadata);

        return Result.Success(book);
    }

    public Result UpdateMetadata(
        string title,
        SupportedLanguage detectedLanguage,
        int pageCount,
        BookMetadata? metadata)
    {
        var trimmedTitle = title?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(trimmedTitle))
        {
            return Result.Failure(BookErrors.InvalidTitle);
        }

        if (trimmedTitle.Length > MaxTitleLength)
        {
            return Result.Failure(BookErrors.MetadataFieldTooLong(nameof(Title), MaxTitleLength));
        }

        if (pageCount < 0)
        {
            return Result.Failure(BookErrors.InvalidPageCount);
        }

        var metadataError = ValidateMetadata(metadata);
        if (metadataError is not null)
        {
            return Result.Failure(metadataError);
        }

        Title = trimmedTitle;
        DetectedLanguage = detectedLanguage;
        PageCount = pageCount;
        ApplyMetadata(metadata);
        return Result.Success();
    }

    public void MarkOpened(DateTimeOffset utcNow)
    {
        LastOpenedAtUtc = utcNow;
    }

    private void ApplyMetadata(BookMetadata? metadata)
    {
        Category = NormalizeOptional(metadata?.Category);
        Author = NormalizeOptional(metadata?.Author);
        Publisher = NormalizeOptional(metadata?.Publisher);
        PublishedDate = NormalizeOptional(metadata?.PublishedDate);
        Edition = NormalizeOptional(metadata?.Edition);
        Isbn = NormalizeOptional(metadata?.Isbn);
        Description = NormalizeOptional(metadata?.Description);
        Tags = NormalizeOptional(metadata?.Tags);
    }

    private static Error? ValidateMetadata(BookMetadata? metadata)
    {
        if (metadata is null)
        {
            return null;
        }

        return CheckLength(metadata.Category, nameof(Category), MaxCategoryLength)
            ?? CheckLength(metadata.Author, nameof(Author), MaxAuthorLength)
            ?? CheckLength(metadata.Publisher, nameof(Publisher), MaxPublisherLength)
            ?? CheckLength(metadata.PublishedDate, nameof(PublishedDate), MaxPublishedDateLength)
            ?? CheckLength(metadata.Edition, nameof(Edition), MaxEditionLength)
            ?? CheckLength(metadata.Isbn, nameof(Isbn), MaxIsbnLength)
            ?? CheckLength(metadata.Description, nameof(Description), MaxDescriptionLength)
            ?? CheckLength(metadata.Tags, nameof(Tags), MaxTagsLength);
    }

    private static Error? CheckLength(string? value, string fieldName, int maxLength)
    {
        var normalized = NormalizeOptional(value);
        if (normalized is not null && normalized.Length > maxLength)
        {
            return BookErrors.MetadataFieldTooLong(fieldName, maxLength);
        }

        return null;
    }

    private static string? NormalizeOptional(string? value)
    {
        var trimmed = value?.Trim();
        return string.IsNullOrWhiteSpace(trimmed) ? null : trimmed;
    }
}
