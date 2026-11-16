import type { NukeArguments } from './nukeMatching';
import type { NukeSnapshot } from './nukeRunner';

export function formatNukeResult(args: NukeArguments | null, result: NukeSnapshot): string {
  let message: string;
  if (result.operation === 'undo') message = `Removed bans/timeouts from ${result.succeeded} users.`;
  else if (args?.action === 'delete') message = `Deleted ${result.succeeded} messages containing ${args.pattern}.`;
  else if (args?.action === 'ban') message = `Banned ${result.succeeded} users matching ${args.pattern}.`;
  else {
    const minutes = args?.timeoutMinutes ?? 10;
    const duration =
      minutes % 1440 === 0 ? `${minutes / 1440}d` : minutes % 60 === 0 ? `${minutes / 60}h` : `${minutes}m`;
    message = `Timed out ${result.succeeded} users matching ${args?.pattern ?? ''} for ${duration}.`;
  }
  if (result.operation === 'nuke' && result.undoable > 0) message += ' Undo with /undo.';
  if (result.phase === 'cancelled' || result.phase === 'failed')
    message += ` ${result.operation === 'undo' ? 'Undo' : 'Nuke'} ${result.phase}.`;
  if (result.failed) message += ` ${result.failed} failed.`;
  const unfinished = Math.max(0, result.total - result.succeeded - result.failed);
  if (unfinished) message += ` ${unfinished} not completed.`;
  if (result.error) message += ` ${result.error}`;
  return message;
}
