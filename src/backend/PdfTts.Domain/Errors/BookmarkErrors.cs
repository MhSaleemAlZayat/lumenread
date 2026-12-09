using PdfTts.Domain.Common;

namespace PdfTts.Domain.Errors;

public static class BookmarkErrors
{
    public static readonly Error NotFound = new("Bookmark.NotFound", "The requested bookmark was not found.");
    public static readonly Error InvalidPageNumber = new("Bookmark.InvalidPageNumber", "Page number must be at least 1.");
    public static readonly Error InvalidSentenceIndex = new("Bookmark.InvalidSentenceIndex", "Sentence index cannot be negative.");
    public static readonly Error EmptySnippet = new("Bookmark.EmptySnippet", "Text snippet cannot be empty.");
    public static readonly Error NoteTooLong = new("Bookmark.NoteTooLong", "Note cannot exceed 2,000 characters.");
}
