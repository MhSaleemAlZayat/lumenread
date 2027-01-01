using FluentValidation;
using Microsoft.Extensions.DependencyInjection;
using PdfTts.Application.Features.Bookmarks;
using PdfTts.Application.Features.Library;
using PdfTts.Application.Features.Progress;
using PdfTts.Application.Features.Tts;

namespace PdfTts.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        // Library
        services.AddScoped<IValidator<UploadBookCommand>, UploadBookValidator>();
        services.AddScoped<IValidator<UpdateBookMetadataCommand>, UpdateBookMetadataValidator>();
        services.AddScoped<UploadBookHandler>();
        services.AddScoped<UpdateBookMetadataHandler>();
        services.AddScoped<ListBooksHandler>();
        services.AddScoped<GetBookByIdHandler>();
        services.AddScoped<GetBookFileHandler>();
        services.AddScoped<DeleteBookHandler>();

        // TTS
        services.AddScoped<IValidator<SynthesizeSentenceCommand>, SynthesizeSentenceValidator>();
        services.AddScoped<SynthesizeSentenceHandler>();
        services.AddScoped<ListVoicesHandler>();
        services.AddScoped<PreviewVoiceHandler>();

        // Progress & Preferences
        services.AddScoped<IValidator<SaveReadingProgressCommand>, SaveReadingProgressValidator>();
        services.AddScoped<IValidator<SaveUserPreferenceCommand>, SaveUserPreferenceValidator>();
        services.AddScoped<GetReadingProgressHandler>();
        services.AddScoped<SaveReadingProgressHandler>();
        services.AddScoped<GetUserPreferenceHandler>();
        services.AddScoped<SaveUserPreferenceHandler>();

        // Bookmarks & Highlights
        services.AddScoped<IValidator<CreateBookmarkCommand>, CreateBookmarkValidator>();
        services.AddScoped<IValidator<UpdateBookmarkCommand>, UpdateBookmarkValidator>();
        services.AddScoped<ListBookmarksHandler>();
        services.AddScoped<CreateBookmarkHandler>();
        services.AddScoped<UpdateBookmarkHandler>();
        services.AddScoped<DeleteBookmarkHandler>();

        return services;
    }
}
