using PdfTts.Domain.Common;

namespace PdfTts.Domain.Errors;

public static class TtsErrors
{
    public static readonly Error EmptyText = new("Tts.EmptyText", "Synthesis text cannot be empty.");
    public static readonly Error TextTooLong = new("Tts.TextTooLong", "Synthesis text exceeds the maximum length of 1,000 characters.");
    public static readonly Error InvalidSpeed = new("Tts.InvalidSpeed", "Playback speed must be between 0.5 and 2.5.");
    public static readonly Error InvalidVoiceId = new("Tts.InvalidVoiceId", "Voice ID cannot be empty.");
    public static readonly Error VoiceNotFound = new("Tts.VoiceNotFound", "The requested voice was not found.");
    public static readonly Error EngineUnavailable = new("Tts.EngineUnavailable", "The selected TTS engine is currently unavailable.");
    public static readonly Error SynthesisFailed = new("Tts.SynthesisFailed", "Failed to synthesize speech audio.");
}
