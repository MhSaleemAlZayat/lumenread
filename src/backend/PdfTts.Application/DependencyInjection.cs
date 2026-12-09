using FluentValidation;
using Microsoft.Extensions.DependencyInjection;
using PdfTts.Application.Features.Library;

namespace PdfTts.Application;

public static class DependencyInjection
{
    public static IServiceCollection AddApplication(this IServiceCollection services)
    {
        services.AddScoped<IValidator<UploadBookCommand>, UploadBookValidator>();
        services.AddScoped<UploadBookHandler>();
        services.AddScoped<ListBooksHandler>();
        services.AddScoped<GetBookByIdHandler>();
        services.AddScoped<GetBookFileHandler>();
        services.AddScoped<DeleteBookHandler>();

        return services;
    }
}
