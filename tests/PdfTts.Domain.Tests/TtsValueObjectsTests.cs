using PdfTts.Domain.Errors;
using PdfTts.Domain.ValueObjects;

namespace PdfTts.Domain.Tests;

public sealed class TtsValueObjectsTests
{
    [Theory]
    [InlineData(0.5)]
    [InlineData(1.0)]
    [InlineData(1.75)]
    [InlineData(2.5)]
    public void PlaybackSpeed_WithinBounds_ShouldSucceed(double speed)
    {
        var result = PlaybackSpeed.Create(speed);

        Assert.True(result.IsSuccess);
        Assert.Equal(speed, result.Value.Value);
    }

    [Theory]
    [InlineData(0.49)]
    [InlineData(0.0)]
    [InlineData(-1.0)]
    [InlineData(2.51)]
    [InlineData(double.NaN)]
    [InlineData(double.PositiveInfinity)]
    public void PlaybackSpeed_OutOfBounds_ShouldFail(double speed)
    {
        var result = PlaybackSpeed.Create(speed);

        Assert.True(result.IsFailure);
        Assert.Equal(TtsErrors.InvalidSpeed, result.Error);
    }

    [Fact]
    public void VoiceId_Valid_ShouldTrimAndSucceed()
    {
        var result = VoiceId.Create("  ar_JO-kareem-medium  ");

        Assert.True(result.IsSuccess);
        Assert.Equal("ar_JO-kareem-medium", result.Value.Value);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void VoiceId_EmptyOrWhitespace_ShouldFail(string? input)
    {
        var result = VoiceId.Create(input);

        Assert.True(result.IsFailure);
        Assert.Equal(TtsErrors.InvalidVoiceId, result.Error);
    }
}
