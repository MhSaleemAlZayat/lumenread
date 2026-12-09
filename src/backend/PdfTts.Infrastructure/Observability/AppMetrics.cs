using System.Diagnostics;
using System.Diagnostics.Metrics;
using PdfTts.Application.Abstractions.Observability;

namespace PdfTts.Infrastructure.Observability;

public sealed class AppMetrics : IAppMetrics, IDisposable
{
    public const string MeterName = "PdfTts.Api";

    private readonly Meter _meter;
    private readonly Histogram<double> _ttsDurationMs;
    private readonly Counter<long> _ttsErrors;
    private readonly Counter<long> _cacheHits;
    private readonly Counter<long> _cacheMisses;
    private readonly Counter<long> _booksUploaded;
    private readonly Counter<long> _unhandledExceptions;

    public AppMetrics()
    {
        _meter = new Meter(MeterName, "1.0.0");
        _ttsDurationMs = _meter.CreateHistogram<double>("pdftts.tts.synthesis.duration", "ms", "TTS synthesis duration in milliseconds.");
        _ttsErrors = _meter.CreateCounter<long>("pdftts.tts.synthesis.errors", description: "Total TTS synthesis errors.");
        _cacheHits = _meter.CreateCounter<long>("pdftts.tts.cache.hits", description: "Total audio cache hits.");
        _cacheMisses = _meter.CreateCounter<long>("pdftts.tts.cache.misses", description: "Total audio cache misses.");
        _booksUploaded = _meter.CreateCounter<long>("pdftts.library.books.uploaded", description: "Total PDF books uploaded.");
        _unhandledExceptions = _meter.CreateCounter<long>("pdftts.http.unhandled_exceptions", description: "Total unhandled HTTP exceptions.");
    }

    public void RecordTtsSynthesis(string engine, string language, bool cacheHit, double durationMs)
    {
        _ttsDurationMs.Record(
            durationMs,
            new TagList
            {
                { "engine", engine },
                { "language", language },
                { "cache_hit", cacheHit }
            });
    }

    public void RecordTtsError(string engine, string errorType)
    {
        _ttsErrors.Add(1, new TagList { { "engine", engine }, { "error_type", errorType } });
    }

    public void RecordCacheHit() => _cacheHits.Add(1);

    public void RecordCacheMiss() => _cacheMisses.Add(1);

    public void RecordBookUploaded() => _booksUploaded.Add(1);

    public void RecordUnhandledException(string exceptionType)
    {
        _unhandledExceptions.Add(1, new KeyValuePair<string, object?>("exception_type", exceptionType));
    }

    public void Dispose() => _meter.Dispose();
}
