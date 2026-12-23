export function safeRedirect(raw, fallback = '/home') {
  if (typeof raw === 'string' && raw.startsWith('/') && !raw.startsWith('//')) return raw;
  return fallback;
}