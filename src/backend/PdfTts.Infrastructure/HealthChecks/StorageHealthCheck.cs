using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.Extensions.Options;
using PdfTts.Infrastructure.Storage;

namespace PdfTts.Infrastructure.HealthChecks;

public sealed class StorageHealthCheck(IOptions<LocalStorageOptions> options) : IHealthCheck
{
    public Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context,
        CancellationToken cancellationToken = default)
    {
        try
        {
            var rootPath = Path.GetFullPath(options.Value.RootPath);
            Directory.CreateDirectory(rootPath);
            return Task.FromResult(HealthCheckResult.Healthy("Local PDF storage directory is accessible."));
        }
        catch (Exception ex)
        {
            return Task.FromResult(HealthCheckResult.Unhealthy("Local PDF storage directory is inaccessible.", ex));
        }
    }
}
