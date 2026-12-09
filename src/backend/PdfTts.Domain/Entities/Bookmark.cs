using PdfTts.Domain.Common;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;

namespace PdfTts.Domain.Entities;

public sealed class Bookmark
{
    public const int MaxSnippetLength = 500;
    public const int MaxNoteLength = 2000;
    public const string DefaultColor = "emerald";

    private Bookmark()
    {
        // Required by EF Core
        TextSnippet = string.Empty;
        Color = DefaultColor;
    }

    private Bookmark(
        Guid id,
        Guid bookId,
        int pageNumber,
        int sentenceIndex,
        string textSnippet,
        BookmarkKind kind,
        string color,
        string? note,
        DateTimeOffset utcNow)
    {
        Id = id;
        BookId = bookId;
        PageNumber = pageNumber;
        SentenceIndex = sentenceIndex;
        TextSnippet = textSnippet;
        Kind = kind;
        Color = color;
        Note = note;
        CreatedAtUtc = utcNow;
        UpdatedAtUtc = utcNow;
    }

    public Guid Id { get; private set; }
    public Guid BookId { get; private set; }
    public int PageNumber { get; private set; }
    public int SentenceIndex { get; private set; }
    public string TextSnippet { get; private set; }
    public BookmarkKind Kind { get; private set; }
    public string Color { get; private set; }
    public string? Note { get; private set; }
    public DateTimeOffset CreatedAtUtc { get; private set; }
    public DateTimeOffset UpdatedAtUtc { get; private set; }

    public static Result<Bookmark> Create(
        Guid bookId,
        int pageNumber,
        int sentenceIndex,
        string textSnippet,
        BookmarkKind kind,
        string? color,
        string? note,
        DateTimeOffset utcNow)
    {
        if (pageNumber < 1)
        {
            return Result.Failure<Bookmark>(BookmarkErrors.InvalidPageNumber);
        }

        if (sentenceIndex < 0)
        {
            return Result.Failure<Bookmark>(BookmarkErrors.InvalidSentenceIndex);
        }

        var trimmedSnippet = textSnippet?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(trimmedSnippet))
        {
            return Result.Failure<Bookmark>(BookmarkErrors.EmptySnippet);
        }

        if (trimmedSnippet.Length > MaxSnippetLength)
        {
            trimmedSnippet = trimmedSnippet[..MaxSnippetLength];
        }

        var normalizedNote = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        if (normalizedNote is not null && normalizedNote.Length > MaxNoteLength)
        {
            return Result.Failure<Bookmark>(BookmarkErrors.NoteTooLong);
        }

        var normalizedColor = string.IsNullOrWhiteSpace(color) ? DefaultColor : color.Trim().ToLowerInvariant();

        return Result.Success(new Bookmark(
            Guid.NewGuid(),
            bookId,
            pageNumber,
            sentenceIndex,
            trimmedSnippet,
            kind,
            normalizedColor,
            normalizedNote,
            utcNow));
    }

    public Result Update(string? note, string? color, DateTimeOffset utcNow)
    {
        var normalizedNote = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        if (normalizedNote is not null && normalizedNote.Length > MaxNoteLength)
        {
            return Result.Failure(BookmarkErrors.NoteTooLong);
        }

        Note = normalizedNote;
        if (!string.IsNullOrWhiteSpace(color))
        {
            Color = color.Trim().ToLowerInvariant();
        }
        UpdatedAtUtc = utcNow;
        return Result.Success();
    }
}
