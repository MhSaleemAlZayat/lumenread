namespace PdfTts.Domain.ValueObjects;

public sealed record BookMetadata(
    string? Category = null,
    string? Author = null,
    string? Publisher = null,
    string? PublishedDate = null,
    string? Edition = null,
    string? Isbn = null,
    string? Description = null,
    string? Tags = null);
