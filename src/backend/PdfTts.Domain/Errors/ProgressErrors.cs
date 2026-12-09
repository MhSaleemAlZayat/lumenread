using PdfTts.Domain.Common;

namespace PdfTts.Domain.Errors;

public static class ProgressErrors
{
    public static readonly Error InvalidPageNumber = new("Progress.InvalidPageNumber", "Page number must be at least 1.");
    public static readonly Error InvalidSentenceIndex = new("Progress.InvalidSentenceIndex", "Sentence index cannot be negative.");
    public static readonly Error InvalidPercentComplete = new("Progress.InvalidPercentComplete", "Percent complete must be between 0 and 100.");
}
