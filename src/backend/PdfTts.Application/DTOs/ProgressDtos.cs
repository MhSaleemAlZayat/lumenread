using PdfTts.Domain.Entities;
using PdfTts.Domain.Enums;

namespace PdfTts.Application.DTOs;

public sealed record ReadingProgressDto(
    Guid BookId,
    int PageNumber,
    int SentenceIndex,
    double PercentComplete,
    string? PreferredVoiceId,
    double? PreferredSpeed,
    DateTimeOffset UpdatedAtUtc)
{
    public static ReadingProgressDto FromEntity(ReadingProgress entity) => new(
        entity.BookId,
        entity.PageNumber,
        entity.SentenceIndex,
        entity.PercentComplete,
        entity.PreferredVoiceId,
        entity.PreferredSpeed,
        entity.UpdatedAtUtc);
}

public sealed record UserPreferenceDto(
    SupportedLanguage UiLanguage,
    string? DefaultEnglishVoiceId,
    string? DefaultArabicVoiceId,
    double DefaultSpeed,
    ThemeMode ThemeMode,
    DateTimeOffset UpdatedAtUtc)
{
    public static UserPreferenceDto FromEntity(UserPreference entity) => new(
        entity.UiLanguage,
        entity.DefaultEnglishVoiceId,
        entity.DefaultArabicVoiceId,
        entity.DefaultSpeed,
        entity.ThemeMode,
        entity.UpdatedAtUtc);
}
