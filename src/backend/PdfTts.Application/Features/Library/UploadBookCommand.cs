using FluentValidation;
using PdfTts.Domain.Entities;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;
using PdfTts.Domain.ValueObjects;

namespace PdfTts.Application.Features.Library;

public sealed record UploadBookCommand(
    string? Title,
    string OriginalFileName,
    long FileSizeBytes,
    int PageCount,
    SupportedLanguage DetectedLanguage,
    Stream Content,
    BookMetadata? Metadata = null);

public sealed class UploadBookValidator : AbstractValidator<UploadBookCommand>
{
    public UploadBookValidator()
    {
        RuleFor(x => x.Title)
            .MaximumLength(Book.MaxTitleLength)
            .When(x => x.Title is not null)
            .WithErrorCode("Book.MetadataFieldTooLong");

        RuleFor(x => x.OriginalFileName)
            .NotEmpty()
            .Must(name => name.Trim().EndsWith(".pdf", StringComparison.OrdinalIgnoreCase))
            .WithErrorCode(BookErrors.InvalidExtension.Code)
            .WithMessage(BookErrors.InvalidExtension.Message);

        RuleFor(x => x.FileSizeBytes)
            .GreaterThan(0)
            .WithErrorCode(BookErrors.EmptyFile.Code)
            .WithMessage(BookErrors.EmptyFile.Message)
            .LessThanOrEqualTo(Book.MaxFileSizeBytes)
            .WithErrorCode(BookErrors.FileTooLarge.Code)
            .WithMessage(BookErrors.FileTooLarge.Message);

        RuleFor(x => x.PageCount)
            .GreaterThanOrEqualTo(0)
            .WithErrorCode(BookErrors.InvalidPageCount.Code)
            .WithMessage(BookErrors.InvalidPageCount.Message);

        RuleFor(x => x.Content)
            .NotNull()
            .WithErrorCode(BookErrors.EmptyFile.Code)
            .WithMessage(BookErrors.EmptyFile.Message);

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
