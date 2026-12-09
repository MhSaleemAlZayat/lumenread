using FluentValidation;
using PdfTts.Domain.Entities;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;

namespace PdfTts.Application.Features.Library;

public sealed record UploadBookCommand(
    string? Title,
    string OriginalFileName,
    long FileSizeBytes,
    int PageCount,
    SupportedLanguage DetectedLanguage,
    Stream Content);

public sealed class UploadBookValidator : AbstractValidator<UploadBookCommand>
{
    public UploadBookValidator()
    {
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
    }
}
