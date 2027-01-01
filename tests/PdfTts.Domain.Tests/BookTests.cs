using PdfTts.Domain.Entities;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;
using PdfTts.Domain.ValueObjects;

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

    [Fact]
    public void Create_WithOptionalMetadata_ShouldTrimAndNormalizeBlankFields()
    {
        var metadata = new BookMetadata(
            Category: "  Algorithms ",
            Author: "Thomas H. Cormen",
            Publisher: "   ",
            PublishedDate: "2022",
            Edition: "4th Edition",
            Isbn: "978-0262046305",
            Description: "  Comprehensive algorithms reference  ",
            Tags: "graphs, dynamic programming");

        var result = Book.Create("CLRS", "clrs.pdf", "clrs.pdf", 2048, 1312, SupportedLanguage.En, DateTimeOffset.UtcNow, metadata);

        Assert.True(result.IsSuccess);
        Assert.Equal("Algorithms", result.Value.Category);
        Assert.Equal("Thomas H. Cormen", result.Value.Author);
        Assert.Null(result.Value.Publisher);
        Assert.Equal("2022", result.Value.PublishedDate);
        Assert.Equal("4th Edition", result.Value.Edition);
        Assert.Equal("978-0262046305", result.Value.Isbn);
        Assert.Equal("Comprehensive algorithms reference", result.Value.Description);
        Assert.Equal("graphs, dynamic programming", result.Value.Tags);
    }

    [Fact]
    public void UpdateMetadata_WithValidValues_ShouldUpdateAllProperties()
    {
        var book = Book.Create("Draft", "draft.pdf", "draft.pdf", 1024, 0, SupportedLanguage.En, DateTimeOffset.UtcNow).Value;

        var update = book.UpdateMetadata(
            "مقدمة في الفلسفة",
            SupportedLanguage.Ar,
            245,
            new BookMetadata(Category: "Philosophy", Author: "أحمد أمين", Edition: "الطبعة الثالثة"));

        Assert.True(update.IsSuccess);
        Assert.Equal("مقدمة في الفلسفة", book.Title);
        Assert.Equal(SupportedLanguage.Ar, book.DetectedLanguage);
        Assert.Equal(245, book.PageCount);
        Assert.Equal("Philosophy", book.Category);
        Assert.Equal("أحمد أمين", book.Author);
        Assert.Equal("الطبعة الثالثة", book.Edition);
    }

    [Fact]
    public void UpdateMetadata_WithTooLongCategory_ShouldFail()
    {
        var book = Book.Create("Book", "book.pdf", "k.pdf", 100, 10, SupportedLanguage.En, DateTimeOffset.UtcNow).Value;

        var result = book.UpdateMetadata(
            "Book",
            SupportedLanguage.En,
            10,
            new BookMetadata(Category: new string('a', Book.MaxCategoryLength + 1)));

        Assert.True(result.IsFailure);
        Assert.Equal("Book.MetadataFieldTooLong", result.Error.Code);
    }
}
