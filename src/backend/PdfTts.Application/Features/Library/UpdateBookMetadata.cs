using FluentValidation;
using Microsoft.Extensions.Logging;
using PdfTts.Application.Abstractions.Persistence;
using PdfTts.Application.DTOs;
using PdfTts.Domain.Common;
using PdfTts.Domain.Entities;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;
using PdfTts.Domain.ValueObjects;

namespace PdfTts.Application.Features.Library;

public sealed record UpdateBookMetadataCommand(
    Guid BookId,
    string Title,
    SupportedLanguage DetectedLanguage,
    int PageCount,
    BookMetadata? Metadata);

public sealed class UpdateBookMetadataValidator : AbstractValidator<UpdateBookMetadataCommand>
{
    public UpdateBookMetadataValidator()
    {
        RuleFor(x => x.Title)
            .NotEmpty()
            .WithErrorCode(BookErrors.InvalidTitle.Code)
            .WithMessage(BookErrors.InvalidTitle.Message)
            .MaximumLength(Book.MaxTitleLength)
            .WithErrorCode("Book.MetadataFieldTooLong");

        RuleFor(x => x.PageCount)
            .GreaterThanOrEqualTo(0)
            .WithErrorCode(BookErrors.InvalidPageCount.Code)
            .WithMessage(BookErrors.InvalidPageCount.Message);

        When(x => x.Metadata is not null, () =>
        {
            RuleFor(x => x.Metadata!.Category)
                .MaximumLength(Book.MaxCategoryLength)
                .WithErrorCode("Book.MetadataFieldTooLong");
            RuleFor(x => x.Metadata!.Author)
                .MaximumLength(Book.MaxAuthorLength)
                .WithErrorCode("Book.MetadataFieldTooLong");
            RuleFor(x => x.Metadata!.Publisher)
                .MaximumLength(Book.MaxPublisherLength)
                .WithErrorCode("Book.MetadataFieldTooLong");
            RuleFor(x => x.Metadata!.PublishedDate)
                .MaximumLength(Book.MaxPublishedDateLength)
                .WithErrorCode("Book.MetadataFieldTooLong");
            RuleFor(x => x.Metadata!.Edition)
                .MaximumLength(Book.MaxEditionLength)
                .WithErrorCode("Book.MetadataFieldTooLong");
            RuleFor(x => x.Metadata!.Isbn)
                .MaximumLength(Book.MaxIsbnLength)
                .WithErrorCode("Book.MetadataFieldTooLong");
            RuleFor(x => x.Metadata!.Description)
                .MaximumLength(Book.MaxDescriptionLength)
                .WithErrorCode("Book.MetadataFieldTooLong");
            RuleFor(x => x.Metadata!.Tags)
                .MaximumLength(Book.MaxTagsLength)
                .WithErrorCode("Book.MetadataFieldTooLong");
        });
    }
}

public sealed class UpdateBookMetadataHandler(
    IBookRepository bookRepository,
    IValidator<UpdateBookMetadataCommand> validator,
    ILogger<UpdateBookMetadataHandler> logger)
{
    public async Task<Result<BookDto>> HandleAsync(UpdateBookMetadataCommand command, CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(command, ct);
        if (!validation.IsValid)
        {
            var first = validation.Errors[0];
            logger.LogWarning(
                "Rejected metadata update for {BookId} due to validation error {ErrorCode}",
                command.BookId,
                first.ErrorCode);
            return Result.Failure<BookDto>(new Error(first.ErrorCode, first.ErrorMessage));
        }

        var book = await bookRepository.GetByIdAsync(command.BookId, ct);
        if (book is null)
        {
            return Result.Failure<BookDto>(BookErrors.NotFound);
        }

        var updateResult = book.UpdateMetadata(
            command.Title,
            command.DetectedLanguage,
            command.PageCount,
            command.Metadata);

        if (updateResult.IsFailure)
        {
            return Result.Failure<BookDto>(updateResult.Error);
        }

        await bookRepository.SaveChangesAsync(ct);

        logger.LogInformation(
            "Updated metadata for book {BookId} (language {Language}, category {Category}, pages {PageCount})",
            book.Id,
            book.DetectedLanguage,
            book.Category ?? "None",
            book.PageCount);

        return Result.Success(BookDto.FromEntity(book));
    }
}
