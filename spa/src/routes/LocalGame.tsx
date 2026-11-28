import { Navigate } from 'react-router-dom';

/** The local board now lives at `/` (the play tab). Old links land there. */
export function LocalGame() {
  return <Navigate to="/" replace />;
}
