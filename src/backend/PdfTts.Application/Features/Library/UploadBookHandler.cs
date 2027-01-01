using FluentValidation;
using Microsoft.Extensions.Logging;
using PdfTts.Application.Abstractions.Observability;
using PdfTts.Application.Abstractions.Persistence;
using PdfTts.Application.Abstractions.Storage;
using PdfTts.Application.DTOs;
using PdfTts.Domain.Common;
using PdfTts.Domain.Entities;
using PdfTts.Domain.Errors;

namespace PdfTts.Application.Features.Library;

public sealed class UploadBookHandler(
    IBookRepository bookRepository,
    IFileStorageService fileStorage,
    IValidator<UploadBookCommand> validator,
    IAppMetrics metrics,
    ILogger<UploadBookHandler> logger)
{
    private static readonly byte[] PdfMagicBytes = "%PDF-"u8.ToArray();

    public async Task<Result<BookDto>> HandleAsync(UploadBookCommand command, CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(command, ct);
        if (!validation.IsValid)
        {
            var first = validation.Errors[0];
            logger.LogWarning("Rejected book upload due to validation error {ErrorCode}", first.ErrorCode);
            return Result.Failure<BookDto>(new Error(first.ErrorCode, first.ErrorMessage));
        }

        if (!await HasValidPdfHeaderAsync(command.Content, ct))
        {
            logger.LogWarning("Rejected book upload: invalid PDF magic bytes");
            return Result.Failure<BookDto>(BookErrors.InvalidMagicBytes);
        }

        var title = string.IsNullOrWhiteSpace(command.Title)
            ? Path.GetFileNameWithoutExtension(command.OriginalFileName.Trim())
            : command.Title.Trim();

        var storageKey = await fileStorage.SavePdfAsync(command.Content, ct);
        var bookResult = Book.Create(
            title,
            command.OriginalFileName,
            storageKey,
            command.FileSizeBytes,
            command.PageCount,
            command.DetectedLanguage,
            DateTimeOffset.UtcNow,
            command.Metadata);

        if (bookResult.IsFailure)
        {
            await fileStorage.DeleteAsync(storageKey, ct);
            return Result.Failure<BookDto>(bookResult.Error);
        }

        try
        {
            await bookRepository.AddAsync(bookResult.Value, ct);
            await bookRepository.SaveChangesAsync(ct);
        }
        catch
        {
            await fileStorage.DeleteAsync(storageKey, ct);
            throw;
        }

        metrics.RecordBookUploaded();
        logger.LogInformation(
            "Uploaded book {BookId} ({FileSizeBytes} bytes, {PageCount} pages, language {Language})",
            bookResult.Value.Id,
            bookResult.Value.FileSizeBytes,
            bookResult.Value.PageCount,
            bookResult.Value.DetectedLanguage);

        return Result.Success(BookDto.FromEntity(bookResult.Value));
    }

    private static async Task<bool> HasValidPdfHeaderAsync(Stream stream, CancellationToken ct)
    {
        if (!stream.CanRead)
        {
            return false;
        }

        var buffer = new byte[PdfMagicBytes.Length];
        var bytesRead = 0;
        while (bytesRead < buffer.Length)
        {
            var read = await stream.ReadAsync(buffer.AsMemory(bytesRead, buffer.Length - bytesRead), ct);
            if (read == 0)
            {
                break;
            }

            bytesRead += read;
        }

        if (stream.CanSeek)
        {
            stream.Position = 0;
        }

        return bytesRead == PdfMagicBytes.Length && buffer.AsSpan().SequenceEqual(PdfMagicBytes);
    }
}
