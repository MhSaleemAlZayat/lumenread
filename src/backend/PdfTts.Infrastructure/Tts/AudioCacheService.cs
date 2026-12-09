using PdfTts.Application.Abstractions.Tts;

namespace PdfTts.Infrastructure.Tts;

/// <summary>
/// Thread-safe bounded LRU cache for recently synthesized audio chunks.
/// </summary>
public sealed class AudioCacheService(int maxEntries = 100) : IAudioCacheService
{
    private readonly int _maxEntries = Math.Max(1, maxEntries);
    private readonly Lock _sync = new();
    private readonly Dictionary<string, LinkedListNode<(string Key, SynthesizedAudio Audio)>> _map = new(StringComparer.Ordinal);
    private readonly LinkedList<(string Key, SynthesizedAudio Audio)> _lru = [];

    public bool TryGet(string cacheKey, out SynthesizedAudio? audio)
    {
        lock (_sync)
        {
            if (_map.TryGetValue(cacheKey, out var node))
            {
                _lru.Remove(node);
                _lru.AddFirst(node);
                audio = node.Value.Audio;
                return true;
            }
        }

        audio = null;
        return false;
    }

    public void Set(string cacheKey, SynthesizedAudio audio)
    {
        lock (_sync)
        {
            if (_map.TryGetValue(cacheKey, out var existing))
            {
                _lru.Remove(existing);
                var updated = new LinkedListNode<(string Key, SynthesizedAudio Audio)>((cacheKey, audio));
                _lru.AddFirst(updated);
                _map[cacheKey] = updated;
                return;
            }

            if (_map.Count >= _maxEntries && _lru.Last is not null)
            {
                var oldest = _lru.Last;
                _lru.RemoveLast();
                _map.Remove(oldest.Value.Key);
            }

            var node = new LinkedListNode<(string Key, SynthesizedAudio Audio)>((cacheKey, audio));
            _lru.AddFirst(node);
            _map[cacheKey] = node;
        }
    }
}
