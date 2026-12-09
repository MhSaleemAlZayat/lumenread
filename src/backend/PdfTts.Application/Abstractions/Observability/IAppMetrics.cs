namespace PdfTts.Application.Abstractions.Observability;

public interface IAppMetrics
{
    void RecordTtsSynthesis(string engine, string language, bool cacheHit, double durationMs);
    void RecordTtsError(string engine, string errorType);
    void RecordCacheHit();
    void RecordCacheMiss();
    void RecordBookUploaded();
    void RecordUnhandledException(string exceptionType);
}
