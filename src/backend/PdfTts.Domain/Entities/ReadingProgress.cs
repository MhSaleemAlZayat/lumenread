using PdfTts.Domain.Common;
using PdfTts.Domain.Errors;
using PdfTts.Domain.ValueObjects;

namespace PdfTts.Domain.Entities;

public sealed class ReadingProgress
{
    private ReadingProgress()
    {
        // Required by EF Core
    }

    private ReadingProgress(
        Guid bookId,
        int pageNumber,
        int sentenceIndex,
        double percentComplete,
        string? preferredVoiceId,
        double? preferredSpeed,
        DateTimeOffset updatedAtUtc)
    {
        BookId = bookId;
        PageNumber = pageNumber;
        SentenceIndex = sentenceIndex;
        PercentComplete = percentComplete;
        PreferredVoiceId = preferredVoiceId;
        PreferredSpeed = preferredSpeed;
        UpdatedAtUtc = updatedAtUtc;
    }

    public Guid BookId { get; private set; }
    public int PageNumber { get; private set; }
    public int SentenceIndex { get; private set; }
    public double PercentComplete { get; private set; }
    public string? PreferredVoiceId { get; private set; }
    public double? PreferredSpeed { get; private set; }
    public DateTimeOffset UpdatedAtUtc { get; private set; }

    public static Result<ReadingProgress> Create(
        Guid bookId,
        int pageNumber,
        int sentenceIndex,
        double percentComplete,
        string? preferredVoiceId,
        double? preferredSpeed,
        DateTimeOffset utcNow)
    {
        var validation = Validate(pageNumber, sentenceIndex, percentComplete, preferredSpeed);
        if (validation.IsFailure)
        {
            return Result.Failure<ReadingProgress>(validation.Error);
        }

        var normalizedVoice = string.IsNullOrWhiteSpace(preferredVoiceId) ? null : preferredVoiceId.Trim();
        var normalizedSpeed = preferredSpeed.HasValue ? Math.Round(preferredSpeed.Value, 2) : (double?)null;

        return Result.Success(new ReadingProgress(
            bookId,
            pageNumber,
            sentenceIndex,
            Math.Round(percentComplete, 2),
            normalizedVoice,
            normalizedSpeed,
            utcNow));
    }

    public Result Update(
        int pageNumber,
        int sentenceIndex,
        double percentComplete,
        string? preferredVoiceId,
        double? preferredSpeed,
        DateTimeOffset utcNow)
    {
        var validation = Validate(pageNumber, sentenceIndex, percentComplete, preferredSpeed);
        if (validation.IsFailure)
        {
            return validation;
        }

        PageNumber = pageNumber;
        SentenceIndex = sentenceIndex;
        PercentComplete = Math.Round(percentComplete, 2);
        PreferredVoiceId = string.IsNullOrWhiteSpace(preferredVoiceId) ? null : preferredVoiceId.Trim();
        PreferredSpeed = preferredSpeed.HasValue ? Math.Round(preferredSpeed.Value, 2) : null;
        UpdatedAtUtc = utcNow;

        return Result.Success();
    }

    private static Result Validate(
        int pageNumber,
        int sentenceIndex,
        double percentComplete,
        double? preferredSpeed)
    {
        if (pageNumber < 1)
        {
            return Result.Failure(ProgressErrors.InvalidPageNumber);
        }

        if (sentenceIndex < 0)
        {
            return Result.Failure(ProgressErrors.InvalidSentenceIndex);
        }

        if (double.IsNaN(percentComplete) || percentComplete < 0 || percentComplete > 100)
        {
            return Result.Failure(ProgressErrors.InvalidPercentComplete);
        }

        if (preferredSpeed.HasValue)
        {
            var speedResult = PlaybackSpeed.Create(preferredSpeed.Value);
            if (speedResult.IsFailure)
            {
                return Result.Failure(speedResult.Error);
            }
        }

        return Result.Success();
    }
}
