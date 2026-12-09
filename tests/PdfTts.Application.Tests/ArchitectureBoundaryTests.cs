using PdfTts.Domain.Common;

namespace PdfTts.Application.Tests;

public sealed class ArchitectureBoundaryTests
{
    [Fact]
    public void DomainAssembly_ShouldNotReferenceApplicationInfrastructureOrApi()
    {
        var referencedNames = typeof(Result).Assembly
            .GetReferencedAssemblies()
            .Select(a => a.Name)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        Assert.DoesNotContain("PdfTts.Application", referencedNames);
        Assert.DoesNotContain("PdfTts.Infrastructure", referencedNames);
        Assert.DoesNotContain("PdfTts.Api", referencedNames);
    }
}
