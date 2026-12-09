using Microsoft.Extensions.Logging;
using PdfTts.Application.Abstractions.Persistence;
using PdfTts.Application.Abstractions.Storage;
using PdfTts.Application.DTOs;
using PdfTts.Domain.Common;
using PdfTts.Domain.Errors;

namespace PdfTts.Application.Features.Library;

public sealed class ListBooksHandler(IBookRepository bookRepository)
{
    public async Task<IReadOnlyList<BookDto>> HandleAsync(CancellationToken ct)
    {
        var books = await bookRepository.ListAllAsync(ct);
        return books
            .OrderByDescending(b => b.LastOpenedAtUtc)
            .Select(BookDto.FromEntity)
            .ToList();
    }
}

public sealed class GetBookByIdHandler(IBookRepository bookRepository)
{
    public async Task<Result<BookDto>> HandleAsync(Guid bookId, CancellationToken ct)
    {
        var book = await bookRepository.GetByIdAsync(bookId, ct);
        return book is null
            ? Result.Failure<BookDto>(BookErrors.NotFound)
            : Result.Success(BookDto.FromEntity(book));
    }
}

public sealed record BookFileStreamResult(Stream Content, string FileName);

public sealed class GetBookFileHandler(
    IBookRepository bookRepository,
    IFileStorageService fileStorage)
{
    public async Task<Result<BookFileStreamResult>> HandleAsync(Guid bookId, CancellationToken ct)
    {
        var book = await bookRepository.GetByIdAsync(bookId, ct);
        if (book is null)
        {
            return Result.Failure<BookFileStreamResult>(BookErrors.NotFound);
        }

        var stream = await fileStorage.OpenReadAsync(book.StorageKey, ct);
        if (stream is null)
        {
            return Result.Failure<BookFileStreamResult>(BookErrors.NotFound);
        }

        return Result.Success(new BookFileStreamResult(stream, book.OriginalFileName));
    }
}

public sealed class DeleteBookHandler(
    IBookRepository bookRepository,
    IFileStorageService fileStorage,
    ILogger<DeleteBookHandler> logger)
{
    public async Task<Result> HandleAsync(Guid bookId, CancellationToken ct)
    {
        var book = await bookRepository.GetByIdAsync(bookId, ct);
        if (book is null)
        {
            return Result.Failure(BookErrors.NotFound);
        }

        bookRepository.Remove(book);
        await bookRepository.SaveChangesAsync(ct);
        await fileStorage.DeleteAsync(book.StorageKey, ct);

        logger.LogInformation("Deleted book {BookId}", bookId);
        return Result.Success();
    }
}
