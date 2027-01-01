export type ImportSourceFormat = 'xml' | 'mxl' | 'mscz' | 'pdf' | 'image' | 'gp' | 'midi' | 'abc' | 'unknown';

export function getImportSourceFormat(filename: string): ImportSourceFormat {
  const lower = filename.toLowerCase();
  if (/\.(xml|musicxml)$/.test(lower)) return 'xml';
  if (/\.mxl$/.test(lower)) return 'mxl';
  if (/\.mscz$/.test(lower)) return 'mscz';
  if (/\.pdf$/.test(lower)) return 'pdf';
  if (/\.(png|jpe?g|tiff?|webp|bmp|heic|heif)$/.test(lower)) return 'image';
  if (/\.(gp|gp4|gp5|gp6|gpx)$/.test(lower)) return 'gp';
  if (/\.(mid|midi)$/.test(lower)) return 'midi';
  if (/\.abc$/.test(lower)) return 'abc';
  return 'unknown';
}
