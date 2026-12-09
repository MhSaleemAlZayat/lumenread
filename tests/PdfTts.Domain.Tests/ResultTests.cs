using PdfTts.Domain.Common;

namespace PdfTts.Domain.Tests;

public sealed class ResultTests
{
    [Fact]
    public void Success_ShouldSetIsSuccessTrue_AndReturnValue()
    {
        var result = Result.Success("hello");

        Assert.True(result.IsSuccess);
        Assert.False(result.IsFailure);
        Assert.Equal(Error.None, result.Error);
        Assert.Equal("hello", result.Value);
    }

    [Fact]
    public void Failure_ShouldSetIsFailureTrue_AndThrowWhenAccessingValue()
    {
        var error = new Error("Test.Error", "Something went wrong.");
        var result = Result.Failure<string>(error);

        Assert.True(result.IsFailure);
        Assert.False(result.IsSuccess);
        Assert.Equal(error, result.Error);
        Assert.Throws<InvalidOperationException>(() => _ = result.Value);
    }
}
