using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PdfTts.Domain.Entities;

namespace PdfTts.Infrastructure.Persistence.Configurations;

public sealed class ReadingProgressConfiguration : IEntityTypeConfiguration<ReadingProgress>
{
    public void Configure(EntityTypeBuilder<ReadingProgress> builder)
    {
        builder.ToTable("ReadingProgresses");

        builder.HasKey(p => p.BookId);

        builder.Property(p => p.PreferredVoiceId)
            .HasMaxLength(200);

        builder.HasOne<Book>()
            .WithOne()
            .HasForeignKey<ReadingProgress>(p => p.BookId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}

public sealed class UserPreferenceConfiguration : IEntityTypeConfiguration<UserPreference>
{
    public void Configure(EntityTypeBuilder<UserPreference> builder)
    {
        builder.ToTable("UserPreferences");

        builder.HasKey(p => p.Id);
        builder.Property(p => p.Id).ValueGeneratedNever();

        builder.Property(p => p.UiLanguage)
            .HasConversion<string>()
            .HasMaxLength(10)
            .IsRequired();

        builder.Property(p => p.DefaultEnglishVoiceId)
            .HasMaxLength(200);

        builder.Property(p => p.DefaultArabicVoiceId)
            .HasMaxLength(200);

        builder.Property(p => p.ThemeMode)
            .HasConversion<string>()
            .HasMaxLength(20)
            .IsRequired();
    }
}
