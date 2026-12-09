using Microsoft.Extensions.Diagnostics.HealthChecks;
using PdfTts.Application.Abstractions.Tts;

namespace PdfTts.Infrastructure.HealthChecks;

public sealed class TtsHealthCheck(ITtsEngineRouter engineRouter) : IHealthCheck
{
    public Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context,
        CancellationToken cancellationToken = default)
    {
        var voices = engineRouter.GetAllVoices();
        if (voices.Count == 0)
        {
            return Task.FromResult(HealthCheckResult.Degraded(
                "No local TTS voice models loaded yet. Download Piper/Kokoro ONNX models into models/."));
        }

        return Task.FromResult(HealthCheckResult.Healthy(
            $"TTS ready with {voices.Count} local voice(s)."));
    }
}
