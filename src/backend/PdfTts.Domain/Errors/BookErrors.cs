using PdfTts.Domain.Common;

namespace PdfTts.Domain.Errors;

public static class BookErrors
{
    public static readonly Error NotFound = new("Book.NotFound", "The requested book was not found.");
    public static readonly Error InvalidTitle = new("Book.InvalidTitle", "Book title cannot be empty.");
    public static readonly Error InvalidExtension = new("Book.InvalidExtension", "Only .pdf files are supported.");
    public static readonly Error InvalidMagicBytes = new("Book.InvalidMagicBytes", "File content is not a valid PDF document.");
    public static readonly Error EmptyFile = new("Book.EmptyFile", "Uploaded PDF file cannot be empty.");
    public static readonly Error FileTooLarge = new("Book.FileTooLarge", "Uploaded PDF file exceeds the 150 MB limit.");
    public static readonly Error InvalidStorageKey = new("Book.InvalidStorageKey", "Storage key cannot be empty.");
    public static readonly Error InvalidPageCount = new("Book.InvalidPageCount", "Page count cannot be negative.");
    public static readonly Error InvalidLanguage = new("Book.InvalidLanguage", "Book language must be 'en' or 'ar'.");

    public static Error MetadataFieldTooLong(string fieldName, int maxLength) =>
        new("Book.MetadataFieldTooLong", $"{fieldName} cannot exceed {maxLength} characters.");
}
