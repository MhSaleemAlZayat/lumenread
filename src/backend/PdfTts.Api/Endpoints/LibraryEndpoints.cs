using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.AspNetCore.Mvc;
using PdfTts.Application.Features.Library;
using PdfTts.Domain.Common;
using PdfTts.Domain.Entities;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;
using PdfTts.Domain.ValueObjects;

namespace PdfTts.Api.Endpoints;

public static class LibraryEndpoints
{
    public static IEndpointRouteBuilder MapLibraryEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("/api/books").WithTags("Library");

        group.MapPost("/", UploadBookAsync)
            .DisableAntiforgery()
            .WithMetadata(new RequestSizeLimitAttribute(Book.MaxFileSizeBytes + (1024 * 1024)))
            .WithName("UploadBook");

        group.MapGet("/", ListBooksAsync)
            .WithName("ListBooks");

        group.MapGet("/{id:guid}", GetBookByIdAsync)
            .WithName("GetBookById");

        group.MapPut("/{id:guid}", UpdateBookMetadataAsync)
            .WithName("UpdateBookMetadata");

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
        [FromForm] string? category,
        [FromForm] string? author,
        [FromForm] string? publisher,
        [FromForm] string? publishedDate,
        [FromForm] string? edition,
        [FromForm] string? isbn,
        [FromForm] string? description,
        [FromForm] string? tags,
        UploadBookHandler handler,
        CancellationToken ct)
    {
        if (!TryParseLanguage(language, allowDefaultEn: true, out var detectedLanguage))
        {
            return MapErrorToProblem(BookErrors.InvalidLanguage);
        }

        await using var stream = file.OpenReadStream();

        var metadata = new BookMetadata(
            category,
            author,
            publisher,
            publishedDate,
            edition,
            isbn,
            description,
            tags);

        var command = new UploadBookCommand(
            title,
            file.FileName,
            file.Length,
            pageCount ?? 0,
            detectedLanguage,
            stream,
            metadata);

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

    private static async Task<IResult> UpdateBookMetadataAsync(
        Guid id,
        UpdateBookMetadataRequest request,
        UpdateBookMetadataHandler handler,
        CancellationToken ct)
    {
        if (!TryParseLanguage(request.Language, allowDefaultEn: false, out var language))
        {
            return MapErrorToProblem(BookErrors.InvalidLanguage);
        }

        var metadata = new BookMetadata(
            request.Category,
            request.Author,
            request.Publisher,
            request.PublishedDate,
            request.Edition,
            request.Isbn,
            request.Description,
            request.Tags);

        var command = new UpdateBookMetadataCommand(
            id,
            request.Title,
            language,
            request.PageCount,
            metadata);

        var result = await handler.HandleAsync(command, ct);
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

    private static bool TryParseLanguage(string? language, bool allowDefaultEn, out SupportedLanguage parsed)
    {
        if (string.IsNullOrWhiteSpace(language))
        {
            parsed = SupportedLanguage.En;
            return allowDefaultEn;
        }

        var trimmed = language.Trim();
        if (string.Equals(trimmed, "ar", StringComparison.OrdinalIgnoreCase))
        {
            parsed = SupportedLanguage.Ar;
            return true;
        }

        if (string.Equals(trimmed, "en", StringComparison.OrdinalIgnoreCase))
        {
            parsed = SupportedLanguage.En;
            return true;
        }

        parsed = SupportedLanguage.En;
        return false;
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

    private sealed record UpdateBookMetadataRequest(
        string Title,
        string Language,
        int PageCount,
        string? Category = null,
        string? Author = null,
        string? Publisher = null,
        string? PublishedDate = null,
        string? Edition = null,
        string? Isbn = null,
        string? Description = null,
        string? Tags = null);
}
