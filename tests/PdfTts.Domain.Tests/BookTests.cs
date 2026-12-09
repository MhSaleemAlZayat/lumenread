using PdfTts.Domain.Entities;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;

namespace PdfTts.Domain.Tests;

public sealed class BookTests
{
    [Theory]
    [InlineData("Clean Architecture", "clean-architecture.pdf", SupportedLanguage.En)]
    [InlineData("مقدمة ابن خلدون", "muqaddimah.pdf", SupportedLanguage.Ar)]
    public void Create_WithValidInput_ShouldSucceed(string title, string fileName, SupportedLanguage language)
    {
        var now = DateTimeOffset.UtcNow;

        var result = Book.Create(title, fileName, "abc123.pdf", 1024, 120, language, now);

        Assert.True(result.IsSuccess);
        Assert.Equal(title, result.Value.Title);
        Assert.Equal(fileName, result.Value.OriginalFileName);
        Assert.Equal(language, result.Value.DetectedLanguage);
        Assert.Equal(now, result.Value.CreatedAtUtc);
        Assert.Equal(now, result.Value.LastOpenedAtUtc);
    }

    [Fact]
    public void Create_WithNonPdfExtension_ShouldFail()
    {
        var result = Book.Create("Notes", "notes.txt", "abc123.pdf", 500, 1, SupportedLanguage.En, DateTimeOffset.UtcNow);

        Assert.True(result.IsFailure);
        Assert.Equal(BookErrors.InvalidExtension, result.Error);
    }

    [Fact]
    public void Create_WithOversizedFile_ShouldFail()
    {
        var result = Book.Create(
            "Huge Book",
            "huge.pdf",
            "abc123.pdf",
            Book.MaxFileSizeBytes + 1,
            1000,
            SupportedLanguage.En,
            DateTimeOffset.UtcNow);

        Assert.True(result.IsFailure);
        Assert.Equal(BookErrors.FileTooLarge, result.Error);
    }

    [Fact]
    public void MarkOpened_ShouldUpdateLastOpenedAtUtc()
    {
        var created = DateTimeOffset.UtcNow.AddDays(-1);
        var reopened = DateTimeOffset.UtcNow;
        var book = Book.Create("Book", "book.pdf", "key.pdf", 100, 10, SupportedLanguage.En, created).Value;

        book.MarkOpened(reopened);

        Assert.Equal(reopened, book.LastOpenedAtUtc);
    }
}
