using FluentValidation;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;
using PdfTts.Domain.ValueObjects;

namespace PdfTts.Application.Features.Progress;

public sealed record SaveReadingProgressCommand(
    Guid BookId,
    int PageNumber,
    int SentenceIndex,
    double PercentComplete,
    string? PreferredVoiceId,
    double? PreferredSpeed);

public sealed class SaveReadingProgressValidator : AbstractValidator<SaveReadingProgressCommand>
{
    public SaveReadingProgressValidator()
    {
        RuleFor(x => x.PageNumber)
            .GreaterThanOrEqualTo(1)
            .WithErrorCode(ProgressErrors.InvalidPageNumber.Code)
            .WithMessage(ProgressErrors.InvalidPageNumber.Message);

        RuleFor(x => x.SentenceIndex)
            .GreaterThanOrEqualTo(0)
            .WithErrorCode(ProgressErrors.InvalidSentenceIndex.Code)
            .WithMessage(ProgressErrors.InvalidSentenceIndex.Message);

        RuleFor(x => x.PercentComplete)
            .InclusiveBetween(0, 100)
            .WithErrorCode(ProgressErrors.InvalidPercentComplete.Code)
            .WithMessage(ProgressErrors.InvalidPercentComplete.Message);

        When(x => x.PreferredSpeed.HasValue, () =>
        {
            RuleFor(x => x.PreferredSpeed!.Value)
                .InclusiveBetween(PlaybackSpeed.Min, PlaybackSpeed.Max)
                .WithErrorCode(TtsErrors.InvalidSpeed.Code)
                .WithMessage(TtsErrors.InvalidSpeed.Message);
        });
    }
}

public sealed record SaveUserPreferenceCommand(
    SupportedLanguage UiLanguage,
    string? DefaultEnglishVoiceId,
    string? DefaultArabicVoiceId,
    double DefaultSpeed,
    ThemeMode ThemeMode);

public sealed class SaveUserPreferenceValidator : AbstractValidator<SaveUserPreferenceCommand>
{
    public SaveUserPreferenceValidator()
    {
        RuleFor(x => x.DefaultSpeed)
            .InclusiveBetween(PlaybackSpeed.Min, PlaybackSpeed.Max)
            .WithErrorCode(TtsErrors.InvalidSpeed.Code)
            .WithMessage(TtsErrors.InvalidSpeed.Message);
    }
}
