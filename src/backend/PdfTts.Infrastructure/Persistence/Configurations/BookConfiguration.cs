using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PdfTts.Domain.Entities;

namespace PdfTts.Infrastructure.Persistence.Configurations;

public sealed class BookConfiguration : IEntityTypeConfiguration<Book>
{
    public void Configure(EntityTypeBuilder<Book> builder)
    {
        builder.ToTable("Books");

        builder.HasKey(b => b.Id);

        builder.Property(b => b.Title)
            .IsRequired()
            .HasMaxLength(500);

        builder.Property(b => b.OriginalFileName)
            .IsRequired()
            .HasMaxLength(500);

        builder.Property(b => b.StorageKey)
            .IsRequired()
            .HasMaxLength(255);

        builder.Property(b => b.DetectedLanguage)
            .HasConversion<string>()
            .HasMaxLength(10)
            .IsRequired();

        builder.HasIndex(b => b.StorageKey)
            .IsUnique();

        builder.HasIndex(b => b.LastOpenedAtUtc);
    }
}
