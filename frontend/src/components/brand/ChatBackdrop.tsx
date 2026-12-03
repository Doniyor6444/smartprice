import './chat-backdrop.css';

/**
 * Quiet geometric backdrop behind the chat area: a thin honeycomb grid (public/bg-hex.svg used as
 * an alpha mask, so the lines take theme colours) that fades out toward the centre where the chat
 * sits. A slow mint pulse sweeps across the lines. Decorative only: no pointer events, aria-hidden.
 */
export function ChatBackdrop() {
  return (
    <div className="cb" aria-hidden>
      <div className="cb-net" />
    </div>
  );
}
