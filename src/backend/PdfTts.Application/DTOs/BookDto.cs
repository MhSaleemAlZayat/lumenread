using PdfTts.Domain.Entities;
using PdfTts.Domain.Enums;

namespace PdfTts.Application.DTOs;

public sealed record BookDto(
    Guid Id,
    string Title,
    string OriginalFileName,
    long FileSizeBytes,
    int PageCount,
    SupportedLanguage DetectedLanguage,
    DateTimeOffset CreatedAtUtc,
    DateTimeOffset LastOpenedAtUtc)
{
    public static BookDto FromEntity(Book book) => new(
        book.Id,
        book.Title,
        book.OriginalFileName,
        book.FileSizeBytes,
        book.PageCount,
        book.DetectedLanguage,
        book.CreatedAtUtc,
        book.LastOpenedAtUtc);
}
