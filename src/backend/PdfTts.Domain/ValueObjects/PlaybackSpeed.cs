using PdfTts.Domain.Common;
using PdfTts.Domain.Errors;

namespace PdfTts.Domain.ValueObjects;

public readonly record struct PlaybackSpeed
{
    public const double Min = 0.5;
    public const double Max = 2.5;
    public static readonly PlaybackSpeed Default = new(1.0);

    public double Value { get; }

    private PlaybackSpeed(double value) => Value = value;

    public static Result<PlaybackSpeed> Create(double value)
    {
        if (double.IsNaN(value) || double.IsInfinity(value) || value < Min || value > Max)
        {
            return Result.Failure<PlaybackSpeed>(TtsErrors.InvalidSpeed);
        }

        return Result.Success(new PlaybackSpeed(Math.Round(value, 2)));
    }
}
