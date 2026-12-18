// Exact, category-scoped matching after removal of explicit size tokens.
// Never fuzzy-match brands, flavours, or product families.
export function imageName(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase()
    .replace(/\b\d+(?:[.,]\d+)?[\s_-]*(?:kilograms?|kgs?|grams?|gms?|g|millilit(?:er|re)s?|ml|lit(?:er|re)s?|ltr|l|pcs?|pieces?)\b/gu, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// Filename is only a suggestion; owners can edit it before upload.
export const fileImageName = name => String(name).replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
