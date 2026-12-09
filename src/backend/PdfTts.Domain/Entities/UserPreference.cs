using PdfTts.Domain.Common;
using PdfTts.Domain.Enums;
using PdfTts.Domain.ValueObjects;

namespace PdfTts.Domain.Entities;

public sealed class UserPreference
{
    public const int SingletonId = 1;

    private UserPreference()
    {
        // Required by EF Core
    }

    private UserPreference(
        SupportedLanguage uiLanguage,
        string? defaultEnglishVoiceId,
        string? defaultArabicVoiceId,
        double defaultSpeed,
        ThemeMode themeMode,
        DateTimeOffset updatedAtUtc)
    {
        Id = SingletonId;
        UiLanguage = uiLanguage;
        DefaultEnglishVoiceId = defaultEnglishVoiceId;
        DefaultArabicVoiceId = defaultArabicVoiceId;
        DefaultSpeed = defaultSpeed;
        ThemeMode = themeMode;
        UpdatedAtUtc = updatedAtUtc;
    }

    public int Id { get; private set; }
    public SupportedLanguage UiLanguage { get; private set; }
    public string? DefaultEnglishVoiceId { get; private set; }
    public string? DefaultArabicVoiceId { get; private set; }
    public double DefaultSpeed { get; private set; }
    public ThemeMode ThemeMode { get; private set; }
    public DateTimeOffset UpdatedAtUtc { get; private set; }

    public static UserPreference CreateDefault(DateTimeOffset utcNow) =>
        new(SupportedLanguage.En, null, null, PlaybackSpeed.Default.Value, ThemeMode.Original, utcNow);

    public Result Update(
        SupportedLanguage uiLanguage,
        string? defaultEnglishVoiceId,
        string? defaultArabicVoiceId,
        double defaultSpeed,
        ThemeMode themeMode,
        DateTimeOffset utcNow)
    {
        var speedResult = PlaybackSpeed.Create(defaultSpeed);
        if (speedResult.IsFailure)
        {
            return Result.Failure(speedResult.Error);
        }

        UiLanguage = uiLanguage;
        DefaultEnglishVoiceId = string.IsNullOrWhiteSpace(defaultEnglishVoiceId) ? null : defaultEnglishVoiceId.Trim();
        DefaultArabicVoiceId = string.IsNullOrWhiteSpace(defaultArabicVoiceId) ? null : defaultArabicVoiceId.Trim();
        DefaultSpeed = speedResult.Value.Value;
        ThemeMode = themeMode;
        UpdatedAtUtc = utcNow;

        return Result.Success();
    }
}
