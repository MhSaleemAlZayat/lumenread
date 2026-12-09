using PdfTts.Domain.Entities;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;

namespace PdfTts.Domain.Tests;

public sealed class BookmarkTests
{
    [Fact]
    public void CreateAndUpdate_WithValidArabicAndEnglishNotes_ShouldSucceed()
    {
        var now = DateTimeOffset.UtcNow;
        var created = Bookmark.Create(
            Guid.NewGuid(),
            4,
            2,
            "Operating systems manage hardware resources.",
            BookmarkKind.Highlight,
            "amber",
            "ملاحظة مهمة للمراجعة",
            now);

        Assert.True(created.IsSuccess);
        Assert.Equal(BookmarkKind.Highlight, created.Value.Kind);
        Assert.Equal("amber", created.Value.Color);
        Assert.Equal("ملاحظة مهمة للمراجعة", created.Value.Note);

        var updated = created.Value.Update("Updated note", "sky", now.AddMinutes(1));
        Assert.True(updated.IsSuccess);
        Assert.Equal("Updated note", created.Value.Note);
        Assert.Equal("sky", created.Value.Color);
    }

    [Fact]
    public void Create_WithEmptySnippet_ShouldFail()
    {
        var result = Bookmark.Create(Guid.NewGuid(), 1, 0, "   ", BookmarkKind.Bookmark, null, null, DateTimeOffset.UtcNow);

        Assert.True(result.IsFailure);
        Assert.Equal(BookmarkErrors.EmptySnippet, result.Error);
    }

    [Fact]
    public void Create_WithNoteExceedingMaxLength_ShouldFail()
    {
        var tooLong = new string('x', Bookmark.MaxNoteLength + 1);
        var result = Bookmark.Create(Guid.NewGuid(), 1, 0, "Valid snippet", BookmarkKind.Bookmark, null, tooLong, DateTimeOffset.UtcNow);

        Assert.True(result.IsFailure);
        Assert.Equal(BookmarkErrors.NoteTooLong, result.Error);
    }
}
