import type { ChatModule } from '~/modules/moduleDefinition';

export function ChatExtensions({ modules }: { modules: ChatModule[] }): React.JSX.Element {
  return (
    <>
      {modules.map(({ id, Component }) => (
        <Component key={id} />
      ))}
    </>
  );
}
