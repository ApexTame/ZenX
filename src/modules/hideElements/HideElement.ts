export function hideElement(selector: string): () => void {
  const style = document.createElement('style');
  style.textContent = `${selector} { display: none !important; }`;
  document.head.append(style);

  return (): void => style.remove();
}
