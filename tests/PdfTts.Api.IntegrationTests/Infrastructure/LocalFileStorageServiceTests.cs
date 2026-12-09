using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using PdfTts.Infrastructure.Storage;

namespace PdfTts.Api.IntegrationTests.Infrastructure;

public sealed class LocalFileStorageServiceTests : IDisposable
{
    private readonly string _tempDir = Path.Combine(Path.GetTempPath(), $"pdftts-test-{Guid.NewGuid():N}");

    [Fact]
    public async Task SaveOpenAndDelete_ShouldRoundTripPdfBytesAndCleanUpFile()
    {
        var sut = CreateSut();
        var expected = "%PDF-1.7\nSample content"u8.ToArray();

        string key;
        await using (var input = new MemoryStream(expected))
        {
            key = await sut.SavePdfAsync(input, CancellationToken.None);
        }

        Assert.EndsWith(".pdf", key, StringComparison.OrdinalIgnoreCase);

        await using (var readStream = await sut.OpenReadAsync(key, CancellationToken.None))
        {
            Assert.NotNull(readStream);
            using var ms = new MemoryStream();
            await readStream.CopyToAsync(ms);
            Assert.Equal(expected, ms.ToArray());
        }

        await sut.DeleteAsync(key, CancellationToken.None);

        Assert.Null(await sut.OpenReadAsync(key, CancellationToken.None));
    }

    [Theory]
    [InlineData("../escape.pdf")]
    [InlineData("sub/file.pdf")]
    [InlineData("..\\escape.pdf")]
    [InlineData("")]
    public async Task OpenReadAndDelete_WithTraversalKey_ShouldThrowArgumentException(string maliciousKey)
    {
        var sut = CreateSut();

        await Assert.ThrowsAsync<ArgumentException>(() => sut.OpenReadAsync(maliciousKey, CancellationToken.None));
        await Assert.ThrowsAsync<ArgumentException>(() => sut.DeleteAsync(maliciousKey, CancellationToken.None));
    }

    private LocalFileStorageService CreateSut() =>
        new(
            Options.Create(new LocalStorageOptions { RootPath = _tempDir }),
            NullLogger<LocalFileStorageService>.Instance);

    public void Dispose()
    {
        if (Directory.Exists(_tempDir))
        {
            Directory.Delete(_tempDir, recursive: true);
        }
    }
}
