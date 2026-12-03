export function loadPdfViewer() {
  try { return require('react-native-pdf').default; } catch { return null; }
}
