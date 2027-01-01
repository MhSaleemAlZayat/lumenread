using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using PdfTts.Application.Abstractions.Tts;
using PdfTts.Domain.Common;
using PdfTts.Domain.Enums;
using PdfTts.Domain.Errors;

namespace PdfTts.Infrastructure.Tts;

public sealed class PiperOptions
{
    public const string SectionName = "Tts:Piper";
    public string ExecutablePath { get; set; } = Path.Combine("models", "piper", "piper.exe");
    public string ModelsDirectory { get; set; } = Path.Combine("models", "piper", "voices");
}

public sealed class PiperTtsEngine : ITtsEngine
{
    private readonly PiperOptions _options;
    private readonly ILogger<PiperTtsEngine> _logger;
    private readonly Dictionary<string, DiscoveredModel> _models;
    private readonly IReadOnlyList<VoiceInfo> _voices;

    public PiperTtsEngine(IOptions<PiperOptions> options, ILogger<PiperTtsEngine> logger)
    {
        _options = options.Value;
        _logger = logger;
        _models = DiscoverModels(_options.ModelsDirectory, _logger);
        _voices = _models.Values.Select(m => m.Voice).ToList();

        if (!IsAvailable)
        {
            _logger.LogWarning(
                "Piper TTS engine is not ready (ExecutableExists: {ExecExists}, ModelsFound: {ModelCount}). Place piper.exe and *.onnx voices under {ModelsDir}.",
                File.Exists(_options.ExecutablePath),
                _voices.Count,
                _options.ModelsDirectory);
        }
        else
        {
            _logger.LogInformation("Piper TTS initialized with {VoiceCount} voice(s)", _voices.Count);
        }
    }

    public TtsEngineType EngineType => TtsEngineType.Piper;

    public bool IsAvailable => File.Exists(_options.ExecutablePath) && _voices.Count > 0;

    public IReadOnlyList<VoiceInfo> GetVoices() => _voices;

    public async Task<Result<SynthesizedAudio>> SynthesizeAsync(SynthesisRequest request, CancellationToken ct)
    {
        if (!IsAvailable)
        {
            return Result.Failure<SynthesizedAudio>(TtsErrors.EngineUnavailable);
        }

        if (!_models.TryGetValue(request.VoiceId.Value, out var model))
        {
            return Result.Failure<SynthesizedAudio>(TtsErrors.VoiceNotFound);
        }

        var sanitizedText = SanitizeTextForSynthesis(request.Text);
        if (string.IsNullOrWhiteSpace(sanitizedText))
        {
            return Result.Failure<SynthesizedAudio>(TtsErrors.EmptyText);
        }

        // Piper uses length_scale = 1 / speed (smaller = faster)
        var lengthScale = (1.0 / request.Speed.Value).ToString("0.00", CultureInfo.InvariantCulture);

        var execFullPath = Path.GetFullPath(_options.ExecutablePath);
        var execDir = Path.GetDirectoryName(execFullPath) ?? Environment.CurrentDirectory;
        var espeakDir = Path.Combine(execDir, "espeak-ng-data");

        var startInfo = new ProcessStartInfo
        {
            FileName = execFullPath,
            WorkingDirectory = execDir,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true,
            StandardInputEncoding = Encoding.UTF8
        };

        startInfo.ArgumentList.Add("--model");
        startInfo.ArgumentList.Add(Path.GetFullPath(model.OnnxPath));
        startInfo.ArgumentList.Add("--length-scale");
        startInfo.ArgumentList.Add(lengthScale);
        if (Directory.Exists(espeakDir))
        {
            startInfo.ArgumentList.Add("--espeak_data");
            startInfo.ArgumentList.Add(espeakDir);
        }
        startInfo.ArgumentList.Add("--output-raw");

        using var process = new Process { StartInfo = startInfo };
        try
        {
            if (!process.Start())
            {
                return Result.Failure<SynthesizedAudio>(TtsErrors.SynthesisFailed);
            }

            using var registration = ct.Register(() =>
            {
                try
                {
                    if (!process.HasExited)
                    {
                        process.Kill(entireProcessTree: true);
                    }
                }
                catch
                {
                    // Process already exited
                }
            });

            await process.StandardInput.WriteLineAsync(sanitizedText.AsMemory(), ct);
            await process.StandardInput.FlushAsync(ct);
            process.StandardInput.Close();

            using var pcmBuffer = new MemoryStream();
            var readOutputTask = process.StandardOutput.BaseStream.CopyToAsync(pcmBuffer, ct);
            var readErrorTask = process.StandardError.ReadToEndAsync(ct);

            await Task.WhenAll(readOutputTask, readErrorTask);
            await process.WaitForExitAsync(ct);

            if (process.ExitCode != 0 || pcmBuffer.Length == 0)
            {
                _logger.LogError(
                    "Piper exited with code {ExitCode} for voice {VoiceId}",
                    process.ExitCode,
                    model.Voice.Id);
                return Result.Failure<SynthesizedAudio>(TtsErrors.SynthesisFailed);
            }

            var wavBytes = BuildWavFromPcm16Mono(pcmBuffer.ToArray(), model.SampleRate);
            return Result.Success(new SynthesizedAudio(wavBytes, "audio/wav", model.SampleRate));
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected Piper synthesis failure for voice {VoiceId}", model.Voice.Id);
            return Result.Failure<SynthesizedAudio>(TtsErrors.SynthesisFailed);
        }
    }

    public static byte[] BuildWavFromPcm16Mono(byte[] pcmData, int sampleRate) =>
        WavEncoder.FromPcm16Mono(pcmData, sampleRate);

    /// <summary>
    /// Strips Unicode replacement characters (U+FFFD), Private Use Area glyphs, non-characters,
    /// zero-width/BiDi controls, and C0/C1 control characters that destabilize espeak-ng and
    /// Piper's VITS vocoder into unintelligible noise.
    /// </summary>
    public static string SanitizeTextForSynthesis(string text)
    {
        if (string.IsNullOrEmpty(text))
        {
            return string.Empty;
        }

        var sb = new StringBuilder(text.Length);
        var lastWasSpace = false;

        foreach (var ch in text)
        {
            if (ch is '\r' or '\n' or '\t' or ' ')
            {
                if (!lastWasSpace && sb.Length > 0)
                {
                    sb.Append(' ');
                    lastWasSpace = true;
                }
                continue;
            }

            if (IsUnsupportedPiperChar(ch))
            {
                continue;
            }

            sb.Append(ch);
            lastWasSpace = false;
        }

        return sb.ToString().Trim();
    }

    private static bool IsUnsupportedPiperChar(char ch) =>
        ch == '\uFFFD' ||
        ch == '\uFEFF' ||
        ch == '\u0640' ||
        (ch >= '\uE000' && ch <= '\uF8FF') ||
        (ch >= '\uFDD0' && ch <= '\uFDEF') ||
        ch >= '\uFFFE' ||
        (ch < '\u0020') ||
        (ch >= '\u007F' && ch <= '\u009F') ||
        (ch >= '\u200B' && ch <= '\u200F') ||
        (ch >= '\u202A' && ch <= '\u202E') ||
        (ch >= '\u2066' && ch <= '\u2069');

    private static Dictionary<string, DiscoveredModel> DiscoverModels(string modelsDir, ILogger logger)
    {
        var result = new Dictionary<string, DiscoveredModel>(StringComparer.OrdinalIgnoreCase);
        if (string.IsNullOrWhiteSpace(modelsDir) || !Directory.Exists(modelsDir))
        {
            return result;
        }

        foreach (var onnxPath in Directory.EnumerateFiles(modelsDir, "*.onnx", SearchOption.AllDirectories))
        {
            var voiceId = Path.GetFileNameWithoutExtension(onnxPath);
            if (!TryParseLanguage(voiceId, out var language))
            {
                continue;
            }

            var sampleRate = ReadSampleRate($"{onnxPath}.json", logger);
            var displayName = FormatDisplayName(voiceId, language);
            var voice = new VoiceInfo(voiceId, displayName, TtsEngineType.Piper, language, "Neutral");
            result[voiceId] = new DiscoveredModel(voice, onnxPath, sampleRate);
        }

        return result;
    }

    private static bool TryParseLanguage(string voiceId, out SupportedLanguage language)
    {
        if (voiceId.StartsWith("ar_", StringComparison.OrdinalIgnoreCase) ||
            voiceId.StartsWith("ar-", StringComparison.OrdinalIgnoreCase))
        {
            language = SupportedLanguage.Ar;
            return true;
        }

        if (voiceId.StartsWith("en_", StringComparison.OrdinalIgnoreCase) ||
            voiceId.StartsWith("en-", StringComparison.OrdinalIgnoreCase))
        {
            language = SupportedLanguage.En;
            return true;
        }

        language = SupportedLanguage.En;
        return false;
    }

    private static int ReadSampleRate(string configJsonPath, ILogger logger)
    {
        const int defaultSampleRate = 22050;
        if (!File.Exists(configJsonPath))
        {
            return defaultSampleRate;
        }

        try
        {
            using var doc = JsonDocument.Parse(File.ReadAllText(configJsonPath));
            if (doc.RootElement.TryGetProperty("audio", out var audio) &&
                audio.TryGetProperty("sample_rate", out var sr) &&
                sr.TryGetInt32(out var rate) &&
                rate > 0)
            {
                return rate;
            }
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "Could not read sample_rate from {ConfigPath}; defaulting to 22050 Hz", configJsonPath);
        }

        return defaultSampleRate;
    }

    private static string FormatDisplayName(string voiceId, SupportedLanguage language)
    {
        var parts = voiceId.Split('-', StringSplitOptions.RemoveEmptyEntries);
        var speaker = parts.Length >= 2 ? parts[1] : voiceId;
        var capitalized = CultureInfo.InvariantCulture.TextInfo.ToTitleCase(speaker.Replace('_', ' '));
        var langLabel = language == SupportedLanguage.Ar ? "Arabic" : "English";
        return $"{capitalized} ({langLabel})";
    }

    private sealed record DiscoveredModel(VoiceInfo Voice, string OnnxPath, int SampleRate);
}
