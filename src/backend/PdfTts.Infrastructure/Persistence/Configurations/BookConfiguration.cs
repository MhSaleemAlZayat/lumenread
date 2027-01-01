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
            .HasMaxLength(Book.MaxTitleLength);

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

        builder.Property(b => b.Category)
            .HasMaxLength(Book.MaxCategoryLength);

        builder.Property(b => b.Author)
            .HasMaxLength(Book.MaxAuthorLength);

        builder.Property(b => b.Publisher)
            .HasMaxLength(Book.MaxPublisherLength);

        builder.Property(b => b.PublishedDate)
            .HasMaxLength(Book.MaxPublishedDateLength);

        builder.Property(b => b.Edition)
            .HasMaxLength(Book.MaxEditionLength);

        builder.Property(b => b.Isbn)
            .HasMaxLength(Book.MaxIsbnLength);

        builder.Property(b => b.Description)
            .HasMaxLength(Book.MaxDescriptionLength);

        builder.Property(b => b.Tags)
            .HasMaxLength(Book.MaxTagsLength);

        builder.HasIndex(b => b.StorageKey)
            .IsUnique();

        builder.HasIndex(b => b.LastOpenedAtUtc);
        builder.HasIndex(b => b.Category);
    }
}
