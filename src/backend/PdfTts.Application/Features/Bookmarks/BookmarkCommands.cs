using FluentValidation;
using PdfTts.Domain.Entities;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;

namespace PdfTts.Application.Features.Bookmarks;

public sealed record CreateBookmarkCommand(
    Guid BookId,
    int PageNumber,
    int SentenceIndex,
    string TextSnippet,
    BookmarkKind Kind,
    string? Color,
    string? Note);

public sealed class CreateBookmarkValidator : AbstractValidator<CreateBookmarkCommand>
{
    public CreateBookmarkValidator()
    {
        RuleFor(x => x.PageNumber)
            .GreaterThanOrEqualTo(1)
            .WithErrorCode(BookmarkErrors.InvalidPageNumber.Code)
            .WithMessage(BookmarkErrors.InvalidPageNumber.Message);

        RuleFor(x => x.SentenceIndex)
            .GreaterThanOrEqualTo(0)
            .WithErrorCode(BookmarkErrors.InvalidSentenceIndex.Code)
            .WithMessage(BookmarkErrors.InvalidSentenceIndex.Message);

        RuleFor(x => x.TextSnippet)
            .Must(s => !string.IsNullOrWhiteSpace(s))
            .WithErrorCode(BookmarkErrors.EmptySnippet.Code)
            .WithMessage(BookmarkErrors.EmptySnippet.Message);

        When(x => x.Note is not null, () =>
        {
            RuleFor(x => x.Note!)
                .MaximumLength(Bookmark.MaxNoteLength)
                .WithErrorCode(BookmarkErrors.NoteTooLong.Code)
                .WithMessage(BookmarkErrors.NoteTooLong.Message);
        });
    }
}

public sealed record UpdateBookmarkCommand(
    Guid BookId,
    Guid BookmarkId,
    string? Note,
    string? Color);

public sealed class UpdateBookmarkValidator : AbstractValidator<UpdateBookmarkCommand>
{
    public UpdateBookmarkValidator()
    {
        When(x => x.Note is not null, () =>
        {
            RuleFor(x => x.Note!)
                .MaximumLength(Bookmark.MaxNoteLength)
                .WithErrorCode(BookmarkErrors.NoteTooLong.Code)
                .WithMessage(BookmarkErrors.NoteTooLong.Message);
        });
    }
}
