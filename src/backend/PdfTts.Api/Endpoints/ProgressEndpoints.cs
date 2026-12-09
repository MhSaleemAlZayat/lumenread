using Microsoft.AspNetCore.Http.HttpResults;
using PdfTts.Application.Features.Progress;
using PdfTts.Domain.Common;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;

namespace PdfTts.Api.Endpoints;

public sealed record SaveReadingProgressHttpRequest(
    int PageNumber,
    int SentenceIndex,
    double PercentComplete,
    string? PreferredVoiceId,
    double? PreferredSpeed);

public sealed record SaveUserPreferenceHttpRequest(
    SupportedLanguage UiLanguage,
    string? DefaultEnglishVoiceId,
    string? DefaultArabicVoiceId,
    double DefaultSpeed,
    ThemeMode ThemeMode);

public static class ProgressEndpoints
{
    public static IEndpointRouteBuilder MapProgressEndpoints(this IEndpointRouteBuilder routes)
    {
        routes.MapGet("/api/books/{id:guid}/progress", GetReadingProgressAsync)
            .WithTags("Progress")
            .WithName("GetReadingProgress");

        routes.MapPut("/api/books/{id:guid}/progress", SaveReadingProgressAsync)
            .WithTags("Progress")
            .WithName("SaveReadingProgress");

        routes.MapGet("/api/preferences", GetPreferencesAsync)
            .WithTags("Preferences")
            .WithName("GetPreferences");

        routes.MapPut("/api/preferences", SavePreferencesAsync)
            .WithTags("Preferences")
            .WithName("SavePreferences");

        return routes;
    }

    private static async Task<IResult> GetReadingProgressAsync(
        Guid id,
        GetReadingProgressHandler handler,
        CancellationToken ct)
    {
        var result = await handler.HandleAsync(id, ct);
        return result.IsSuccess
            ? Results.Ok(result.Value)
            : MapErrorToProblem(result.Error);
    }

    private static async Task<IResult> SaveReadingProgressAsync(
        Guid id,
        SaveReadingProgressHttpRequest request,
        SaveReadingProgressHandler handler,
        CancellationToken ct)
    {
        var command = new SaveReadingProgressCommand(
            id,
            request.PageNumber,
            request.SentenceIndex,
            request.PercentComplete,
            request.PreferredVoiceId,
            request.PreferredSpeed);

        var result = await handler.HandleAsync(command, ct);
        return result.IsSuccess
            ? Results.Ok(result.Value)
            : MapErrorToProblem(result.Error);
    }

    private static async Task<IResult> GetPreferencesAsync(
        GetUserPreferenceHandler handler,
        CancellationToken ct)
    {
        var pref = await handler.HandleAsync(ct);
        return Results.Ok(pref);
    }

    private static async Task<IResult> SavePreferencesAsync(
        SaveUserPreferenceHttpRequest request,
        SaveUserPreferenceHandler handler,
        CancellationToken ct)
    {
        var command = new SaveUserPreferenceCommand(
            request.UiLanguage,
            request.DefaultEnglishVoiceId,
            request.DefaultArabicVoiceId,
            request.DefaultSpeed,
            request.ThemeMode);

        var result = await handler.HandleAsync(command, ct);
        return result.IsSuccess
            ? Results.Ok(result.Value)
            : MapErrorToProblem(result.Error);
    }

    private static ProblemHttpResult MapErrorToProblem(Error error)
    {
        var statusCode = error.Code == BookErrors.NotFound.Code
            ? StatusCodes.Status404NotFound
            : StatusCodes.Status400BadRequest;

        return TypedResults.Problem(
            title: error.Code,
            detail: error.Message,
            statusCode: statusCode);
    }
}
