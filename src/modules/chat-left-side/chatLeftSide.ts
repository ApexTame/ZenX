export function moveChatToLeft(pageDocument: Document): () => void {
  const style = pageDocument.createElement('style');
  style.textContent = `
    @media (min-width: 1024px) {
      #sidebar-wrapper {
        order: 2 !important;
      }

      #sidebar-wrapper ~ div:has(#channel-chatroom) {
        order: 1 !important;
      }

      [data-theatre='false'] main:has(~ div #channel-chatroom) {
        order: 2 !important;
      }

      [data-theatre='false'] main ~ div:has(#channel-chatroom) {
        order: 1 !important;
      }

      [data-theatre='false'] div:has(> main):has(~ div #channel-chatroom) {
        order: 2 !important;
      }

      [data-theatre='false'] div:has(> main) ~ div:has(#channel-chatroom) {
        order: 1 !important;
      }

      [data-theatre='true'] #sidebar-wrapper ~ div:has(#channel-chatroom) {
        flex-direction: row-reverse !important;
        min-width: 0;
      }

      [data-theatre='true'] #injected-channel-player div:has(> div > [aria-label='Loaded progress']) {
        left: var(--chat-width) !important;
      }
    }
  `;
  (pageDocument.head ?? pageDocument.documentElement).append(style);

  return (): void => style.remove();
}
