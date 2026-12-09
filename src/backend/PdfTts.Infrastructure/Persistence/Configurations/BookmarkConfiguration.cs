using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PdfTts.Domain.Entities;

namespace PdfTts.Infrastructure.Persistence.Configurations;

public sealed class BookmarkConfiguration : IEntityTypeConfiguration<Bookmark>
{
    public void Configure(EntityTypeBuilder<Bookmark> builder)
    {
        builder.ToTable("Bookmarks");

        builder.HasKey(b => b.Id);

        builder.Property(b => b.TextSnippet)
            .IsRequired()
            .HasMaxLength(Bookmark.MaxSnippetLength);

        builder.Property(b => b.Kind)
            .HasConversion<string>()
            .HasMaxLength(20)
            .IsRequired();

        builder.Property(b => b.Color)
            .IsRequired()
            .HasMaxLength(32);

        builder.Property(b => b.Note)
            .HasMaxLength(Bookmark.MaxNoteLength);

        builder.HasOne<Book>()
            .WithMany()
            .HasForeignKey(b => b.BookId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasIndex(b => new { b.BookId, b.PageNumber, b.SentenceIndex });
    }
}
