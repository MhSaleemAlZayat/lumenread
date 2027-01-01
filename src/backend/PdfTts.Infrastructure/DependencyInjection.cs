using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using PdfTts.Application.Abstractions.Language;
using PdfTts.Application.Abstractions.Observability;
using PdfTts.Application.Abstractions.Persistence;
using PdfTts.Application.Abstractions.Storage;
using PdfTts.Application.Abstractions.Tts;
using PdfTts.Infrastructure.HealthChecks;
using PdfTts.Infrastructure.Language;
using PdfTts.Infrastructure.Observability;
using PdfTts.Infrastructure.Persistence;
using PdfTts.Infrastructure.Persistence.Repositories;
using PdfTts.Infrastructure.Storage;
using PdfTts.Infrastructure.Tts;

namespace PdfTts.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        services.AddDbContext<AppDbContext>((sp, options) =>
        {
            var resolvedConfig = sp.GetRequiredService<IConfiguration>();
            var connectionString = resolvedConfig.GetConnectionString("DefaultConnection")
                ?? "Data Source=data/pdftts.db";
            EnsureSqliteDirectoryExists(connectionString);
            options.UseSqlite(connectionString);
        });

        services.Configure<LocalStorageOptions>(options =>
        {
            var configuredRoot = configuration[$"{LocalStorageOptions.SectionName}:RootPath"];
            if (!string.IsNullOrWhiteSpace(configuredRoot))
            {
                options.RootPath = configuredRoot;
            }
        });

        services.Configure<PiperOptions>(options =>
        {
            var execPath = configuration[$"{PiperOptions.SectionName}:ExecutablePath"];
            options.ExecutablePath = ResolvePathOrFallbackToAncestor(
                string.IsNullOrWhiteSpace(execPath) ? options.ExecutablePath : execPath);

            var modelsDir = configuration[$"{PiperOptions.SectionName}:ModelsDirectory"];
            options.ModelsDirectory = ResolvePathOrFallbackToAncestor(
                string.IsNullOrWhiteSpace(modelsDir) ? options.ModelsDirectory : modelsDir);
        });

        services.Configure<KokoroOptions>(options =>
        {
            var modelPath = configuration[$"{KokoroOptions.SectionName}:ModelPath"];
            options.ModelPath = ResolvePathOrFallbackToAncestor(
                string.IsNullOrWhiteSpace(modelPath) ? options.ModelPath : modelPath);

            var voicesPath = configuration[$"{KokoroOptions.SectionName}:VoicesPath"];
            options.VoicesPath = ResolvePathOrFallbackToAncestor(
                string.IsNullOrWhiteSpace(voicesPath) ? options.VoicesPath : voicesPath);

            var tokensPath = configuration[$"{KokoroOptions.SectionName}:TokensPath"];
            options.TokensPath = ResolvePathOrFallbackToAncestor(
                string.IsNullOrWhiteSpace(tokensPath) ? options.TokensPath : tokensPath);

            var dataDir = configuration[$"{KokoroOptions.SectionName}:DataDir"];
            options.DataDir = ResolvePathOrFallbackToAncestor(
                string.IsNullOrWhiteSpace(dataDir) ? options.DataDir : dataDir);

            var numThreadsRaw = configuration[$"{KokoroOptions.SectionName}:NumThreads"];
            if (int.TryParse(numThreadsRaw, out var configuredThreads) && configuredThreads > 0)
            {
                options.NumThreads = configuredThreads;
            }
        });

        services.AddScoped<IBookRepository, BookRepository>();
        services.AddScoped<IProgressRepository, ProgressRepository>();
        services.AddScoped<IPreferenceRepository, PreferenceRepository>();
        services.AddScoped<IBookmarkRepository, BookmarkRepository>();
        services.AddSingleton<IFileStorageService, LocalFileStorageService>();
        services.AddSingleton<IAppMetrics, AppMetrics>();
        services.AddSingleton<ILanguageDetector, UnicodeLanguageDetector>();
        services.AddSingleton<IAudioCacheService>(_ => new AudioCacheService(maxEntries: 100));
        services.AddSingleton<ITtsEngine, KokoroTtsEngine>();
        services.AddSingleton<ITtsEngine, PiperTtsEngine>();
        services.AddSingleton<ITtsEngineRouter, TtsEngineRouter>();

        services.AddHealthChecks()
            .AddCheck<DatabaseHealthCheck>("sqlite", tags: ["ready"])
            .AddCheck<StorageHealthCheck>("local-storage", tags: ["ready"])
            .AddCheck<TtsHealthCheck>("tts-engines", tags: ["ready"]);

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

    private static string ResolvePathOrFallbackToAncestor(string configuredPath)
    {
        if (Path.IsPathRooted(configuredPath) || File.Exists(configuredPath) || Directory.Exists(configuredPath))
        {
            return configuredPath;
        }

        var current = new DirectoryInfo(Directory.GetCurrentDirectory());
        for (var depth = 0; depth < 5 && current is not null; depth++)
        {
            var candidate = Path.Combine(current.FullName, configuredPath);
            if (File.Exists(candidate) || Directory.Exists(candidate))
            {
                return candidate;
            }
            current = current.Parent;
        }

        return configuredPath;
    }
}
