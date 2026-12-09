using Microsoft.AspNetCore.Http.HttpResults;
using PdfTts.Application.Features.Bookmarks;
using PdfTts.Domain.Common;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;

namespace PdfTts.Api.Endpoints;

public sealed record CreateBookmarkHttpRequest(
    int PageNumber,
    int SentenceIndex,
    string TextSnippet,
    BookmarkKind Kind,
    string? Color = null,
    string? Note = null);

public sealed record UpdateBookmarkHttpRequest(
    string? Note = null,
    string? Color = null);

public static class BookmarkEndpoints
{
    public static IEndpointRouteBuilder MapBookmarkEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("/api/books/{bookId:guid}/bookmarks").WithTags("Bookmarks");

        group.MapGet("/", ListBookmarksAsync)
            .WithName("ListBookmarks");

        group.MapPost("/", CreateBookmarkAsync)
            .WithName("CreateBookmark");

        group.MapPatch("/{bookmarkId:guid}", UpdateBookmarkAsync)
            .WithName("UpdateBookmark");

        group.MapDelete("/{bookmarkId:guid}", DeleteBookmarkAsync)
            .WithName("DeleteBookmark");

        return routes;
    }

    private static async Task<IResult> ListBookmarksAsync(
        Guid bookId,
        ListBookmarksHandler handler,
        CancellationToken ct)
    {
        var result = await handler.HandleAsync(bookId, ct);
        return result.IsSuccess
            ? Results.Ok(result.Value)
            : MapErrorToProblem(result.Error);
    }

    private static async Task<IResult> CreateBookmarkAsync(
        Guid bookId,
        CreateBookmarkHttpRequest request,
        CreateBookmarkHandler handler,
        CancellationToken ct)
    {
        var command = new CreateBookmarkCommand(
            bookId,
            request.PageNumber,
            request.SentenceIndex,
            request.TextSnippet,
            request.Kind,
            request.Color,
            request.Note);

        var result = await handler.HandleAsync(command, ct);
        return result.IsSuccess
            ? Results.Created($"/api/books/{bookId}/bookmarks/{result.Value.Id}", result.Value)
            : MapErrorToProblem(result.Error);
    }

    private static async Task<IResult> UpdateBookmarkAsync(
        Guid bookId,
        Guid bookmarkId,
        UpdateBookmarkHttpRequest request,
        UpdateBookmarkHandler handler,
        CancellationToken ct)
    {
        var command = new UpdateBookmarkCommand(bookId, bookmarkId, request.Note, request.Color);
        var result = await handler.HandleAsync(command, ct);
        return result.IsSuccess
            ? Results.Ok(result.Value)
            : MapErrorToProblem(result.Error);
    }

    private static async Task<IResult> DeleteBookmarkAsync(
        Guid bookId,
        Guid bookmarkId,
        DeleteBookmarkHandler handler,
        CancellationToken ct)
    {
        var result = await handler.HandleAsync(bookId, bookmarkId, ct);
        return result.IsSuccess
            ? Results.NoContent()
            : MapErrorToProblem(result.Error);
    }

    private static ProblemHttpResult MapErrorToProblem(Error error)
    {
        var statusCode = error.Code == BookErrors.NotFound.Code || error.Code == BookmarkErrors.NotFound.Code
            ? StatusCodes.Status404NotFound
            : StatusCodes.Status400BadRequest;

        return TypedResults.Problem(
            title: error.Code,
            detail: error.Message,
            statusCode: statusCode);
    }
}
