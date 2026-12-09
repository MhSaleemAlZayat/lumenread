using FluentValidation;
using Microsoft.Extensions.DependencyInjection;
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
        services.AddScoped<UploadBookHandler>();
        services.AddScoped<ListBooksHandler>();
        services.AddScoped<GetBookByIdHandler>();
        services.AddScoped<GetBookFileHandler>();
        services.AddScoped<DeleteBookHandler>();

        // TTS
        services.AddScoped<IValidator<SynthesizeSentenceCommand>, SynthesizeSentenceValidator>();
        services.AddScoped<SynthesizeSentenceHandler>();
        services.AddScoped<ListVoicesHandler>();
        services.AddScoped<PreviewVoiceHandler>();

        // Progress & Preferences (handlers registered once Infrastructure repos are wired in Slice 2)
        services.AddScoped<IValidator<SaveReadingProgressCommand>, SaveReadingProgressValidator>();
        services.AddScoped<IValidator<SaveUserPreferenceCommand>, SaveUserPreferenceValidator>();

        return services;
    }
}
