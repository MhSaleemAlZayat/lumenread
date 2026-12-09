using FluentValidation;
using PdfTts.Application.Abstractions.Persistence;
using PdfTts.Application.DTOs;
using PdfTts.Domain.Common;
using PdfTts.Domain.Entities;
using PdfTts.Domain.Errors;

namespace PdfTts.Application.Features.Progress;

public sealed class GetReadingProgressHandler(
    IBookRepository bookRepository,
    IProgressRepository progressRepository)
{
    public async Task<Result<ReadingProgressDto>> HandleAsync(Guid bookId, CancellationToken ct)
    {
        var book = await bookRepository.GetByIdAsync(bookId, ct);
        if (book is null)
        {
            return Result.Failure<ReadingProgressDto>(BookErrors.NotFound);
        }

        var progress = await progressRepository.GetByBookIdAsync(bookId, ct);
        if (progress is null)
        {
            var initial = ReadingProgress.Create(bookId, 1, 0, 0, null, null, book.CreatedAtUtc).Value;
            return Result.Success(ReadingProgressDto.FromEntity(initial));
        }

        return Result.Success(ReadingProgressDto.FromEntity(progress));
    }
}

public sealed class SaveReadingProgressHandler(
    IBookRepository bookRepository,
    IProgressRepository progressRepository,
    IValidator<SaveReadingProgressCommand> validator)
{
    public async Task<Result<ReadingProgressDto>> HandleAsync(
        SaveReadingProgressCommand command,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(command, ct);
        if (!validation.IsValid)
        {
            var first = validation.Errors[0];
            return Result.Failure<ReadingProgressDto>(new Error(first.ErrorCode, first.ErrorMessage));
        }

        var book = await bookRepository.GetByIdAsync(command.BookId, ct);
        if (book is null)
        {
            return Result.Failure<ReadingProgressDto>(BookErrors.NotFound);
        }

        var now = DateTimeOffset.UtcNow;
        var existing = await progressRepository.GetByBookIdAsync(command.BookId, ct);

        if (existing is null)
        {
            var created = ReadingProgress.Create(
                command.BookId,
                command.PageNumber,
                command.SentenceIndex,
                command.PercentComplete,
                command.PreferredVoiceId,
                command.PreferredSpeed,
                now);

            if (created.IsFailure)
            {
                return Result.Failure<ReadingProgressDto>(created.Error);
            }

            await progressRepository.UpsertAsync(created.Value, ct);
            existing = created.Value;
        }
        else
        {
            var updated = existing.Update(
                command.PageNumber,
                command.SentenceIndex,
                command.PercentComplete,
                command.PreferredVoiceId,
                command.PreferredSpeed,
                now);

            if (updated.IsFailure)
            {
                return Result.Failure<ReadingProgressDto>(updated.Error);
            }

            await progressRepository.UpsertAsync(existing, ct);
        }

        book.MarkOpened(now);
        await progressRepository.SaveChangesAsync(ct);

        return Result.Success(ReadingProgressDto.FromEntity(existing));
    }
}

public sealed class GetUserPreferenceHandler(IPreferenceRepository preferenceRepository)
{
    public async Task<UserPreferenceDto> HandleAsync(CancellationToken ct)
    {
        var pref = await preferenceRepository.GetAsync(ct)
            ?? UserPreference.CreateDefault(DateTimeOffset.UtcNow);
        return UserPreferenceDto.FromEntity(pref);
    }
}

public sealed class SaveUserPreferenceHandler(
    IPreferenceRepository preferenceRepository,
    IValidator<SaveUserPreferenceCommand> validator)
{
    public async Task<Result<UserPreferenceDto>> HandleAsync(
        SaveUserPreferenceCommand command,
        CancellationToken ct)
    {
        var validation = await validator.ValidateAsync(command, ct);
        if (!validation.IsValid)
        {
            var first = validation.Errors[0];
            return Result.Failure<UserPreferenceDto>(new Error(first.ErrorCode, first.ErrorMessage));
        }

        var now = DateTimeOffset.UtcNow;
        var pref = await preferenceRepository.GetAsync(ct) ?? UserPreference.CreateDefault(now);

        var updateResult = pref.Update(
            command.UiLanguage,
            command.DefaultEnglishVoiceId,
            command.DefaultArabicVoiceId,
            command.DefaultSpeed,
            command.ThemeMode,
            now);

        if (updateResult.IsFailure)
        {
            return Result.Failure<UserPreferenceDto>(updateResult.Error);
        }

        await preferenceRepository.UpsertAsync(pref, ct);
        await preferenceRepository.SaveChangesAsync(ct);

        return Result.Success(UserPreferenceDto.FromEntity(pref));
    }
}
