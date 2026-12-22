// The installed app loads from file://, where "/x.png" points at the drive root.
const BACKEND = (typeof window !== 'undefined' && window.APP_CONFIG && window.APP_CONFIG.backendUrl)
  || process.env.REACT_APP_BACKEND_URL || '';

export const assetUrl = (src) => {
  if (!src || !src.startsWith('/')) return src;
  return src.startsWith('/api/') ? `${BACKEND}${src}` : `${process.env.PUBLIC_URL || ''}${src}`;
};
