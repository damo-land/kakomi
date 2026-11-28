import { Navigate } from 'react-router-dom';

/** `/play` has no screen of its own; the play screen lives at `/`. */
export function Lobby() {
  return <Navigate to="/" replace />;
}
