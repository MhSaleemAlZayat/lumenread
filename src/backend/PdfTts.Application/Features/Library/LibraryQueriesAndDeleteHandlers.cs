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
