using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PdfTts.Application.Features.Library;
using PdfTts.Domain.Common;
using PdfTts.Domain.Entities;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;

namespace PdfTts.Api.Endpoints;

public static class LibraryEndpoints
{
    public static IEndpointRouteBuilder MapLibraryEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("/api/books").WithTags("Library");

        group.MapPost("/", UploadBookAsync)
            .DisableAntiforgery()
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(Book.MaxFileSizeBytes + (1024 * 1024)))
            .WithName("UploadBook");

        group.MapGet("/", ListBooksAsync)
            .WithName("ListBooks");

        group.MapGet("/{id:guid}", GetBookByIdAsync)
            .WithName("GetBookById");

        group.MapGet("/{id:guid}/file", GetBookFileAsync)
            .WithName("GetBookFile");

        group.MapDelete("/{id:guid}", DeleteBookAsync)
            .WithName("DeleteBook");

        return routes;
    }

    private static async Task<IResult> UploadBookAsync(
        IFormFile file,
        [FromForm] string? title,
        [FromForm] int? pageCount,
        [FromForm] string? language,
        UploadBookHandler handler,
        CancellationToken ct)
    {
        var detectedLanguage = ParseLanguage(language);
        await using var stream = file.OpenReadStream();

        var command = new UploadBookCommand(
            title,
            file.FileName,
            file.Length,
            pageCount ?? 0,
            detectedLanguage,
            stream);

        var result = await handler.HandleAsync(command, ct);
        if (result.IsFailure)
        {
            return MapErrorToProblem(result.Error);
        }

        return Results.Created($"/api/books/{result.Value.Id}", result.Value);
    }

    private static async Task<IResult> ListBooksAsync(
        ListBooksHandler handler,
        CancellationToken ct)
    {
        var books = await handler.HandleAsync(ct);
        return Results.Ok(books);
    }

    private static async Task<IResult> GetBookByIdAsync(
        Guid id,
        GetBookByIdHandler handler,
        CancellationToken ct)
    {
        var result = await handler.HandleAsync(id, ct);
        return result.IsSuccess
            ? Results.Ok(result.Value)
            : MapErrorToProblem(result.Error);
    }

    private static async Task<IResult> GetBookFileAsync(
        Guid id,
        GetBookFileHandler handler,
        CancellationToken ct)
    {
        var result = await handler.HandleAsync(id, ct);
        if (result.IsFailure)
        {
            return MapErrorToProblem(result.Error);
        }

        return Results.File(
            result.Value.Content,
            contentType: "application/pdf",
            fileDownloadName: result.Value.FileName,
            enableRangeProcessing: true);
    }

    private static async Task<IResult> DeleteBookAsync(
        Guid id,
        DeleteBookHandler handler,
        CancellationToken ct)
    {
        var result = await handler.HandleAsync(id, ct);
        return result.IsSuccess
            ? Results.NoContent()
            : MapErrorToProblem(result.Error);
    }

    private static SupportedLanguage ParseLanguage(string? language) =>
        string.Equals(language?.Trim(), "ar", StringComparison.OrdinalIgnoreCase)
            ? SupportedLanguage.Ar
            : SupportedLanguage.En;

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
