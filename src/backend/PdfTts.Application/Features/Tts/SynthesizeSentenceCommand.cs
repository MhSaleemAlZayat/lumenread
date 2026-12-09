using FluentValidation;
using PdfTts.Domain.Errors;
using PdfTts.Domain.ValueObjects;

namespace PdfTts.Application.Features.Tts;

public sealed record SynthesizeSentenceCommand(
    string Text,
    string VoiceId,
    double Speed = 1.0);

public sealed class SynthesizeSentenceValidator : AbstractValidator<SynthesizeSentenceCommand>
{
    public const int MaxTextLength = 1000;

    public SynthesizeSentenceValidator()
    {
        RuleFor(x => x.Text)
            .Must(text => !string.IsNullOrWhiteSpace(text))
            .WithErrorCode(TtsErrors.EmptyText.Code)
            .WithMessage(TtsErrors.EmptyText.Message)
            .Must(text => (text?.Trim().Length ?? 0) <= MaxTextLength)
            .WithErrorCode(TtsErrors.TextTooLong.Code)
            .WithMessage(TtsErrors.TextTooLong.Message);

        RuleFor(x => x.VoiceId)
            .NotEmpty()
            .WithErrorCode(TtsErrors.InvalidVoiceId.Code)
            .WithMessage(TtsErrors.InvalidVoiceId.Message);

        RuleFor(x => x.Speed)
            .InclusiveBetween(PlaybackSpeed.Min, PlaybackSpeed.Max)
            .WithErrorCode(TtsErrors.InvalidSpeed.Code)
            .WithMessage(TtsErrors.InvalidSpeed.Message);
    }
}
