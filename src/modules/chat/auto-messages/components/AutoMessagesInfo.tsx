import { EditorHeading } from '~/UI/EditorHeading';
import { autoMessageVariables } from '~/modules/chat/auto-messages/autoMessageRules';

export function AutoMessagesInfo(): React.JSX.Element {
  return (
    <div className="zenx-auto-message-info">
      <EditorHeading title="How it works" description="Messages are sent from your signed-in account." />
      <ol>
        <li>Choose a channel and trigger.</li>
        <li>Write a message. Add emotes or variables if you want.</li>
        <li>Save it and keep that channel open.</li>
      </ol>
      <span>Toggle each message separately, or turn Auto Messages off to pause them all.</span>
      <span>In Emotes, choose My subscriptions or a subscribed channel to find your unlocked emotes.</span>
      <EditorHeading
        title="Variables"
        description="Insert variable shows what works with your trigger. You can also type these yourself."
      />
      <dl className="zenx-auto-message-variable-guide">
        {autoMessageVariables.map(({ value, description }) => (
          <div key={value}>
            <dt>
              <code>{value}</code>
            </dt>
            <dd>{description}</dd>
          </div>
        ))}
      </dl>
      <span>
        Timers support {'{channel}'} only. Chat matches support {'{user}'}, {'{channel}'}, and {'{message}'}. Gifted
        subscriptions and raids also support {'{count}'} instead of {'{message}'}.
      </span>
      <div className="zenx-auto-message-example">
        <span>Example: a subscription for 3 months</span>
        <code>{'Thanks {user} for {count} months in {channel}!'}</code>
        <span>Thanks Alex for 3 months in apex-tame!</span>
      </div>
      <EditorHeading title="Matching and timing" />
      <span>
        Chat matches ignore capitalization. A command such as !discord also matches !discord hello. Patterns use * for
        any text and ? for one character.
      </span>
      <span>
        Your own messages are ignored. Only the first match responds. Cooldowns and chat limits can skip replies;
        skipped replies are not sent later.
      </span>
      <span>Timers start when you open the channel. If you open it in several tabs, only one sends messages.</span>
    </div>
  );
}
