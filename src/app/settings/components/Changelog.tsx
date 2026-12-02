import type { ReactNode } from 'react';
import { formatLocaleDateHeading } from '~/common/locale';
import changelog from '../../../../Changelog.md?raw';

function renderInline(value: string, line: number): ReactNode[] {
  return value.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, index) => {
    const key = `${line}-${index}`;

    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={key}>{part.slice(1, -1)}</code>;
    }

    if (part.startsWith('**') && part.endsWith('**')) {
      return <b key={key}>{part.slice(2, -2)}</b>;
    }

    return part;
  });
}

function renderChangelog(markdown: string): ReactNode[] {
  const lines = markdown.replaceAll('\r', '').split('\n');
  const blocks: ReactNode[] = [];
  let line = 0;

  while (line < lines.length) {
    const value = lines[line]?.trim() ?? '';

    if (!value) {
      line += 1;
      continue;
    }

    const heading = /^(#{1,3})\s+(.+)$/.exec(value);

    if (heading) {
      const headingText = formatLocaleDateHeading(heading[2] ?? '');
      const content = renderInline(headingText, line);
      blocks.push(heading[1]?.length === 1 ? <h3 key={line}>{content}</h3> : <h4 key={line}>{content}</h4>);
      line += 1;
      continue;
    }

    if (/^[-*]\s+/.test(value)) {
      const items: ReactNode[] = [];

      while (line < lines.length) {
        const item = /^[-*]\s+(.+)$/.exec(lines[line]?.trim() ?? '');
        if (!item) break;
        items.push(<li key={line}>{renderInline(item[1] ?? '', line)}</li>);
        line += 1;
      }

      blocks.push(<ul key={`list-${line}`}>{items}</ul>);
      continue;
    }

    const paragraph: string[] = [value];
    const paragraphLine = line;
    line += 1;

    while (line < lines.length) {
      const nextLine = lines[line]?.trim() ?? '';
      if (!nextLine || /^(#{1,3})\s+/.test(nextLine) || /^[-*]\s+/.test(nextLine)) break;
      paragraph.push(nextLine);
      line += 1;
    }

    blocks.push(<p key={paragraphLine}>{renderInline(paragraph.join(' '), paragraphLine)}</p>);
  }

  return blocks;
}

const changelogBlocks = renderChangelog(changelog);
const issuesUrl = 'https://github.com/ApexTame/ZenX/issues';
const versionLabel = `v${import.meta.env.VITE_ZENX_VERSION}`;

export default function Changelog(): React.JSX.Element {
  return (
    <div className="zenx-options-changelog">
      <div className="zenx-options-changelog-body">
        <h2>Changelog</h2>
        {changelogBlocks.length ? changelogBlocks : <p>No changelog entries yet.</p>}
      </div>
      <div className="zenx-options-changelog-footer">
        <span className="zenx-options-changelog-version">ZenX · {versionLabel}</span>
        <a className="zenx-options-changelog-report" href={issuesUrl} target="_blank" rel="noopener noreferrer">
          Have Feedback? Report it.
        </a>
      </div>
    </div>
  );
}
