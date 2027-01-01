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
    DateTimeOffset LastOpenedAtUtc,
    string? Category = null,
    string? Author = null,
    string? Publisher = null,
    string? PublishedDate = null,
    string? Edition = null,
    string? Isbn = null,
    string? Description = null,
    string? Tags = null)
{
    public static BookDto FromEntity(Book book) => new(
        book.Id,
        book.Title,
        book.OriginalFileName,
        book.FileSizeBytes,
        book.PageCount,
        book.DetectedLanguage,
        book.CreatedAtUtc,
        book.LastOpenedAtUtc,
        book.Category,
        book.Author,
        book.Publisher,
        book.PublishedDate,
        book.Edition,
        book.Isbn,
        book.Description,
        book.Tags);
}
