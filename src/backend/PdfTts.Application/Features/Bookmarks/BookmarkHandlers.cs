using FluentValidation;
using PdfTts.Application.Abstractions.Persistence;
using PdfTts.Application.DTOs;
using PdfTts.Domain.Common;
using PdfTts.Domain.Entities;
using PdfTts.Domain.Errors;

namespace PdfTts.Application.Features.Bookmarks;

public sealed class ListBookmarksHandler(
    IBookRepository bookRepository,
    IBookmarkRepository bookmarkRepository)
{
    public async Task<Result<IReadOnlyList<BookmarkDto>>> HandleAsync(Guid bookId, CancellationToken ct)
    {
        var book = await bookRepository.GetByIdAsync(bookId, ct);
        if (book is null)
        {
            return Result.Failure<IReadOnlyList<BookmarkDto>>(BookErrors.NotFound);
        }

        var items = await bookmarkRepository.ListByBookIdAsync(bookId, ct);
        IReadOnlyList<BookmarkDto> dtos = items
            .OrderBy(b => b.PageNumber)
            .ThenBy(b => b.SentenceIndex)
            .Select(BookmarkDto.FromEntity)
            .ToList();

        return Result.Success(dtos);
    }
}

public sealed class CreateBookmarkHandler(
    IBookRepository bookRepository,
    IBookmarkRepository bookmarkRepository,
    IValidator<CreateBookmarkCommand> validator)
{
    public async Task<Result<BookmarkDto>> HandleAsync(CreateBookmarkCommand command, CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(command, ct);
        if (!validation.IsValid)
        {
            var first = validation.Errors[0];
            return Result.Failure<BookmarkDto>(new Error(first.ErrorCode, first.ErrorMessage));
        }

        var book = await bookRepository.GetByIdAsync(command.BookId, ct);
        if (book is null)
        {
            return Result.Failure<BookmarkDto>(BookErrors.NotFound);
        }

        var created = Bookmark.Create(
            command.BookId,
            command.PageNumber,
            command.SentenceIndex,
            command.TextSnippet,
            command.Kind,
            command.Color,
            command.Note,
            DateTimeOffset.UtcNow);

        if (created.IsFailure)
        {
            return Result.Failure<BookmarkDto>(created.Error);
        }

        await bookmarkRepository.AddAsync(created.Value, ct);
        await bookmarkRepository.SaveChangesAsync(ct);

        return Result.Success(BookmarkDto.FromEntity(created.Value));
    }
}

public sealed class UpdateBookmarkHandler(
    IBookmarkRepository bookmarkRepository,
    IValidator<UpdateBookmarkCommand> validator)
{
    public async Task<Result<BookmarkDto>> HandleAsync(UpdateBookmarkCommand command, CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(command, ct);
        if (!validation.IsValid)
        {
            var first = validation.Errors[0];
            return Result.Failure<BookmarkDto>(new Error(first.ErrorCode, first.ErrorMessage));
        }

        var bookmark = await bookmarkRepository.GetByIdAsync(command.BookId, command.BookmarkId, ct);
        if (bookmark is null)
        {
            return Result.Failure<BookmarkDto>(BookmarkErrors.NotFound);
        }

        var updated = bookmark.Update(command.Note, command.Color, DateTimeOffset.UtcNow);
        if (updated.IsFailure)
        {
            return Result.Failure<BookmarkDto>(updated.Error);
        }

        await bookmarkRepository.SaveChangesAsync(ct);
        return Result.Success(BookmarkDto.FromEntity(bookmark));
    }
}

public sealed class DeleteBookmarkHandler(IBookmarkRepository bookmarkRepository)
{
    public async Task<Result> HandleAsync(Guid bookId, Guid bookmarkId, CancellationToken ct)
    {
        var bookmark = await bookmarkRepository.GetByIdAsync(bookId, bookmarkId, ct);
        if (bookmark is null)
        {
            return Result.Failure(BookmarkErrors.NotFound);
        }

        bookmarkRepository.Remove(bookmark);
        await bookmarkRepository.SaveChangesAsync(ct);
        return Result.Success();
    }
}
