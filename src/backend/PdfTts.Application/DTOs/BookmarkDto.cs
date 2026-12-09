using PdfTts.Domain.Entities;
using PdfTts.Domain.Enums;

namespace PdfTts.Application.DTOs;

public sealed record BookmarkDto(
    Guid Id,
    Guid BookId,
    int PageNumber,
    int SentenceIndex,
    string TextSnippet,
    BookmarkKind Kind,
    string Color,
    string? Note,
    DateTimeOffset CreatedAtUtc,
    DateTimeOffset UpdatedAtUtc)
{
    public static BookmarkDto FromEntity(Bookmark entity) => new(
        entity.Id,
        entity.BookId,
        entity.PageNumber,
        entity.SentenceIndex,
        entity.TextSnippet,
        entity.Kind,
        entity.Color,
        entity.Note,
        entity.CreatedAtUtc,
        entity.UpdatedAtUtc);
}
