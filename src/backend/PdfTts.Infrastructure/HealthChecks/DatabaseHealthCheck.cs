using Microsoft.Extensions.Diagnostics.HealthChecks;
using PdfTts.Infrastructure.Persistence;

namespace PdfTts.Infrastructure.HealthChecks;

public sealed class DatabaseHealthCheck(AppDbContext dbContext) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context,
        CancellationToken cancellationToken = default)
    {
        try
        {
            var canConnect = await dbContext.Database.CanConnectAsync(cancellationToken);
            return canConnect
                ? HealthCheckResult.Healthy("SQLite database is reachable.")
                : HealthCheckResult.Unhealthy("Cannot connect to SQLite database.");
        }
        catch (Exception ex)
        {
            return HealthCheckResult.Unhealthy("SQLite health check failed.", ex);
        }
    }
}
