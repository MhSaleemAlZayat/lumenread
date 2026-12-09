using PdfTts.Domain.Entities;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;

namespace PdfTts.Domain.Tests;

public sealed class ProgressEntitiesTests
{
    [Fact]
    public void ReadingProgress_CreateAndUpdate_WithValidValues_ShouldSucceed()
    {
        var now = DateTimeOffset.UtcNow;
        var bookId = Guid.NewGuid();

        var created = ReadingProgress.Create(bookId, 5, 12, 24.5, "en_US-amy-medium", 1.25, now);

        Assert.True(created.IsSuccess);
        Assert.Equal(5, created.Value.PageNumber);
        Assert.Equal(12, created.Value.SentenceIndex);
        Assert.Equal(1.25, created.Value.PreferredSpeed);

        var updated = created.Value.Update(6, 0, 30.0, "ar_JO-clartts-medium", 1.5, now.AddMinutes(1));
        Assert.True(updated.IsSuccess);
        Assert.Equal(6, created.Value.PageNumber);
        Assert.Equal("ar_JO-clartts-medium", created.Value.PreferredVoiceId);
    }

    [Theory]
    [InlineData(0, 0, 10, 1.0, "Progress.InvalidPageNumber")]
    [InlineData(1, -1, 10, 1.0, "Progress.InvalidSentenceIndex")]
    [InlineData(1, 0, 101, 1.0, "Progress.InvalidPercentComplete")]
    [InlineData(1, 0, 10, 3.0, "Tts.InvalidSpeed")]
    public void ReadingProgress_Create_WithInvalidInput_ShouldFail(
        int page,
        int sentence,
        double percent,
        double speed,
        string expectedCode)
    {
        var result = ReadingProgress.Create(Guid.NewGuid(), page, sentence, percent, null, speed, DateTimeOffset.UtcNow);

        Assert.True(result.IsFailure);
        Assert.Equal(expectedCode, result.Error.Code);
    }

    [Fact]
    public void UserPreference_Update_WithInvalidSpeed_ShouldFail()
    {
        var pref = UserPreference.CreateDefault(DateTimeOffset.UtcNow);

        var result = pref.Update(SupportedLanguage.Ar, null, "ar_JO-clartts-medium", 0.2, ThemeMode.Dark, DateTimeOffset.UtcNow);

        Assert.True(result.IsFailure);
        Assert.Equal(TtsErrors.InvalidSpeed, result.Error);
    }
}
