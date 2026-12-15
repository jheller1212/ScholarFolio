import { Quote } from 'lucide-react';
import { OWNER_BIO_MAX_LENGTH } from '../lib/constants';

interface OwnerBioProps {
  bio: string | null | undefined;
}

/**
 * The verified owner's own description, shown above the generated narrative so
 * readers can tell the researcher's words from ours. Plain text: React escapes
 * it, and `whitespace-pre-line` keeps the owner's line breaks.
 */
export function OwnerBio({ bio }: OwnerBioProps) {
  const text = (bio ?? '').trim().slice(0, OWNER_BIO_MAX_LENGTH);
  if (!text) return null;
  return (
    <figure className="mb-4 rounded-lg border-l-4 border-[#2d7d7d] bg-[#eaf4f4]/60 dark:bg-[#2d7d7d]/10 px-4 py-3">
      <figcaption className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#2d7d7d] dark:text-[#5bbdbd] mb-1.5">
        <Quote className="h-3.5 w-3.5" aria-hidden="true" />
        In their own words
      </figcaption>
      <blockquote className="text-sm leading-relaxed text-gray-800 dark:text-gray-200 whitespace-pre-line break-words">
        {text}
      </blockquote>
    </figure>
  );
}
