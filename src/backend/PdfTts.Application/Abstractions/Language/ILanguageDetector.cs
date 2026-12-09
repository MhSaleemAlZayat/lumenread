using PdfTts.Domain.Enums;

namespace PdfTts.Application.Abstractions.Language;

public interface ILanguageDetector
{
    SupportedLanguage Detect(string text, SupportedLanguage fallback = SupportedLanguage.En);
}
