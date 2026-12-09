using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using PdfTts.Application.Abstractions.Observability;
using PdfTts.Application.Abstractions.Persistence;
using PdfTts.Application.Abstractions.Storage;
using PdfTts.Infrastructure.HealthChecks;
using PdfTts.Infrastructure.Observability;
using PdfTts.Infrastructure.Persistence;
using PdfTts.Infrastructure.Persistence.Repositories;
using PdfTts.Infrastructure.Storage;

namespace PdfTts.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var connectionString = configuration.GetConnectionString("DefaultConnection")
            ?? "Data Source=data/pdftts.db";

        EnsureSqliteDirectoryExists(connectionString);

        services.AddDbContext<AppDbContext>(options => options.UseSqlite(connectionString));

        services.Configure<LocalStorageOptions>(options =>
        {
            var configuredRoot = configuration[$"{LocalStorageOptions.SectionName}:RootPath"];
            if (!string.IsNullOrWhiteSpace(configuredRoot))
            {
                options.RootPath = configuredRoot;
            }
        });

        services.AddScoped<IBookRepository, BookRepository>();
        services.AddSingleton<IFileStorageService, LocalFileStorageService>();
        services.AddSingleton<IAppMetrics, AppMetrics>();

        services.AddHealthChecks()
            .AddCheck<DatabaseHealthCheck>("sqlite", tags: ["ready"])
            .AddCheck<StorageHealthCheck>("local-storage", tags: ["ready"]);

        return services;
    }

    private static void EnsureSqliteDirectoryExists(string connectionString)
    {
        const string prefix = "Data Source=";
        var index = connectionString.IndexOf(prefix, StringComparison.OrdinalIgnoreCase);
        if (index < 0)
        {
            return;
        }

        var pathPart = connectionString[(index + prefix.Length)..].Split(';')[0].Trim();
        if (string.IsNullOrWhiteSpace(pathPart) || pathPart.Equals(":memory:", StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        var directory = Path.GetDirectoryName(Path.GetFullPath(pathPart));
        if (!string.IsNullOrWhiteSpace(directory))
        {
            Directory.CreateDirectory(directory);
        }
    }
}
