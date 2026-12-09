using PdfTts.Domain.Common;
using PdfTts.Domain.Errors;

namespace PdfTts.Domain.ValueObjects;

public readonly record struct VoiceId
{
    public string Value { get; }

    private VoiceId(string value) => Value = value;

    public static Result<VoiceId> Create(string? value)
    {
        var trimmed = value?.Trim() ?? string.Empty;
        if (string.IsNullOrWhiteSpace(trimmed))
        {
            return Result.Failure<VoiceId>(TtsErrors.InvalidVoiceId);
        }

        return Result.Success(new VoiceId(trimmed));
    }

    public override string ToString() => Value;
}
