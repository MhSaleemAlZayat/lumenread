using Microsoft.AspNetCore.Http.HttpResults;
using PdfTts.Application.Features.Tts;
using PdfTts.Domain.Common;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;

namespace PdfTts.Api.Endpoints;

public sealed record SynthesizeHttpRequest(string Text, string VoiceId, double Speed = 1.0);
public sealed record PreviewVoiceHttpRequest(string VoiceId);

public static class TtsEndpoints
{
    public static IEndpointRouteBuilder MapTtsEndpoints(this IEndpointRouteBuilder routes)
    {
        routes.MapGet("/api/voices", ListVoices)
            .WithTags("TTS")
            .WithName("ListVoices");

        var group = routes.MapGroup("/api/tts").WithTags("TTS");

        group.MapPost("/synthesize", SynthesizeAsync)
            .WithName("SynthesizeSentence");

        group.MapPost("/preview", PreviewVoiceAsync)
            .WithName("PreviewVoice");

        return routes;
    }

    private static IResult ListVoices(string? language, ListVoicesHandler handler)
    {
        SupportedLanguage? filter = language?.Trim().ToLowerInvariant() switch
        {
            "en" => SupportedLanguage.En,
            "ar" => SupportedLanguage.Ar,
            _ => null
        };

        return Results.Ok(handler.Handle(filter));
    }

    private static async Task<IResult> SynthesizeAsync(
        SynthesizeHttpRequest request,
        SynthesizeSentenceHandler handler,
        HttpContext httpContext,
        CancellationToken ct)
    {
        var command = new SynthesizeSentenceCommand(request.Text, request.VoiceId, request.Speed);
        var result = await handler.HandleAsync(command, ct);

        if (result.IsFailure)
        {
            return MapErrorToProblem(result.Error);
        }

        httpContext.Response.Headers.CacheControl = "no-store";
        return Results.File(result.Value.AudioBytes, result.Value.ContentType);
    }

    private static async Task<IResult> PreviewVoiceAsync(
        PreviewVoiceHttpRequest request,
        PreviewVoiceHandler handler,
        HttpContext httpContext,
        CancellationToken ct)
    {
        var result = await handler.HandleAsync(request.VoiceId, ct);

        if (result.IsFailure)
        {
            return MapErrorToProblem(result.Error);
        }

        httpContext.Response.Headers.CacheControl = "no-store";
        return Results.File(result.Value.AudioBytes, result.Value.ContentType);
    }

    private static ProblemHttpResult MapErrorToProblem(Error error)
    {
        var statusCode = error.Code switch
        {
            var c when c == TtsErrors.VoiceNotFound.Code => StatusCodes.Status404NotFound,
            var c when c == TtsErrors.EngineUnavailable.Code => StatusCodes.Status503ServiceUnavailable,
            var c when c == TtsErrors.SynthesisFailed.Code => StatusCodes.Status500InternalServerError,
            _ => StatusCodes.Status400BadRequest
        };

        return TypedResults.Problem(
            title: error.Code,
            detail: error.Message,
            statusCode: statusCode);
    }
}
