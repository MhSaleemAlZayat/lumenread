using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using PdfTts.Application.Abstractions.Storage;

namespace PdfTts.Infrastructure.Storage;

public sealed class LocalStorageOptions
{
    public const string SectionName = "Storage";
    public string RootPath { get; set; } = Path.Combine("data", "storage");
}

public sealed class LocalFileStorageService : IFileStorageService
{
    private readonly string _rootFullPath;
    private readonly ILogger<LocalFileStorageService> _logger;

    public LocalFileStorageService(
        IOptions<LocalStorageOptions> options,
        ILogger<LocalFileStorageService> logger)
    {
        _logger = logger;
        _rootFullPath = Path.GetFullPath(options.Value.RootPath);
        Directory.CreateDirectory(_rootFullPath);
    }

    public async Task<string> SavePdfAsync(Stream content, CancellationToken ct)
    {
        var storageKey = $"{Guid.NewGuid():N}.pdf";
        var targetPath = ResolveSafePath(storageKey);

        await using var fileStream = new FileStream(
            targetPath,
            FileMode.CreateNew,
            FileAccess.Write,
            FileShare.None,
            bufferSize: 81920,
            useAsync: true);

        await content.CopyToAsync(fileStream, ct);
        await fileStream.FlushAsync(ct);

        _logger.LogDebug("Saved PDF blob under storage key {StorageKey}", storageKey);
        return storageKey;
    }

    public Task<Stream?> OpenReadAsync(string storageKey, CancellationToken ct)
    {
        var targetPath = ResolveSafePath(storageKey);
        if (!File.Exists(targetPath))
        {
            return Task.FromResult<Stream?>(null);
        }

        Stream stream = new FileStream(
            targetPath,
            FileMode.Open,
            FileAccess.Read,
            FileShare.Read,
            bufferSize: 81920,
            useAsync: true);

        return Task.FromResult<Stream?>(stream);
    }

    public Task DeleteAsync(string storageKey, CancellationToken ct)
    {
        var targetPath = ResolveSafePath(storageKey);
        if (File.Exists(targetPath))
        {
            File.Delete(targetPath);
            _logger.LogDebug("Deleted PDF blob for storage key {StorageKey}", storageKey);
        }

        return Task.CompletedTask;
    }

    private string ResolveSafePath(string storageKey)
    {
        if (string.IsNullOrWhiteSpace(storageKey) ||
            !string.Equals(Path.GetFileName(storageKey), storageKey, StringComparison.Ordinal))
        {
            throw new ArgumentException("Invalid storage key.", nameof(storageKey));
        }

        var fullPath = Path.GetFullPath(Path.Combine(_rootFullPath, storageKey));
        var normalizedRoot = _rootFullPath.EndsWith(Path.DirectorySeparatorChar)
            ? _rootFullPath
            : _rootFullPath + Path.DirectorySeparatorChar;

        if (!fullPath.StartsWith(normalizedRoot, StringComparison.OrdinalIgnoreCase))
        {
            throw new ArgumentException("Storage key resolves outside storage root.", nameof(storageKey));
        }

        return fullPath;
    }
}
