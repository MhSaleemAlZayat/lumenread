using PdfTts.Api.Middleware;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();

var app = builder.Build();

app.UseExceptionHandler();

app.MapGet("/health", () => Results.Ok(new
{
    status = "healthy",
    service = "PdfTts.Api",
    timestampUtc = DateTimeOffset.UtcNow
}))
.WithName("HealthCheck");

app.Run();

public partial class Program;
