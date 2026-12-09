namespace PdfTts.Application.Abstractions.Storage;

public interface IFileStorageService
{
    Task<string> SavePdfAsync(Stream content, CancellationToken ct);
    Task<Stream?> OpenReadAsync(string storageKey, CancellationToken ct);
    Task DeleteAsync(string storageKey, CancellationToken ct);
}
