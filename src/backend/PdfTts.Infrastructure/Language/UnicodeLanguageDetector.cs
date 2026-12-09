using PdfTts.Application.Abstractions.Language;
using PdfTts.Domain.Enums;

namespace PdfTts.Infrastructure.Language;

public sealed class UnicodeLanguageDetector : ILanguageDetector
{
    public SupportedLanguage Detect(string text, SupportedLanguage fallback = SupportedLanguage.En)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            return fallback;
        }

        var arabicCount = 0;
        var latinCount = 0;

        foreach (var ch in text)
        {
            if (IsArabicChar(ch))
            {
                arabicCount++;
            }
            else if (ch is (>= 'A' and <= 'Z') or (>= 'a' and <= 'z'))
            {
                latinCount++;
            }
        }

        if (arabicCount == 0 && latinCount == 0)
        {
            return fallback;
        }

        return arabicCount >= latinCount ? SupportedLanguage.Ar : SupportedLanguage.En;
    }

    private static bool IsArabicChar(char ch) =>
        ch is (>= '\u0600' and <= '\u06FF')
            or (>= '\u0750' and <= '\u077F')
            or (>= '\u08A0' and <= '\u08FF')
            or (>= '\uFB50' and <= '\uFDFF')
            or (>= '\uFE70' and <= '\uFEFF');
}
