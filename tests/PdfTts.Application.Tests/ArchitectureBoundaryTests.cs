using PdfTts.Application.Abstractions.Observability;
using PdfTts.Domain.Common;

namespace PdfTts.Application.Tests;

public sealed class ArchitectureBoundaryTests
{
    [Fact]
    public void DomainAssembly_ShouldNotReferenceApplicationInfrastructureApiOrLogging()
    {
        var referencedNames = typeof(Result).Assembly
            .GetReferencedAssemblies()
            .Select(a => a.Name)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        Assert.DoesNotContain("PdfTts.Application", referencedNames);
        Assert.DoesNotContain("PdfTts.Infrastructure", referencedNames);
        Assert.DoesNotContain("PdfTts.Api", referencedNames);
        Assert.DoesNotContain("Serilog", referencedNames);
        Assert.DoesNotContain("Microsoft.Extensions.Logging", referencedNames);
    }

    [Fact]
    public void ApplicationAssembly_ShouldNotReferenceInfrastructureApiOrSerilog()
    {
        var referencedNames = typeof(IAppMetrics).Assembly
            .GetReferencedAssemblies()
            .Select(a => a.Name)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        Assert.DoesNotContain("PdfTts.Infrastructure", referencedNames);
        Assert.DoesNotContain("PdfTts.Api", referencedNames);
        Assert.DoesNotContain("Serilog", referencedNames);
    }
}
