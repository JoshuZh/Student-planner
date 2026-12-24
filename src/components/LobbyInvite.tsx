import { useLobby } from '../lobby';

/** "Study with me?" from someone in your room. Shown on every page, and stays until answered. */
export function LobbyInvite() {
  const { invite, dismissInvite, studyWith } = useLobby();
  if (!invite) return null;
  const min = Math.ceil((invite.endsAt - Date.now()) / 60_000);
  return (
    <div className="lobby-invite" role="status">
      <div><b>{invite.name}</b> wants to study with you{invite.state === 'study' && min > 0 ? `. ${min} min left on their timer.` : '.'}</div>
      <div className="row">
        <button className="btn primary" onClick={() => studyWith(invite)}>Study together</button>
        <button className="btn" onClick={dismissInvite}>Not now</button>
      </div>
    </div>
  );
}
