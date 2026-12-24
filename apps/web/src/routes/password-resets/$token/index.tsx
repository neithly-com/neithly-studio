import { createFileRoute } from "@tanstack/react-router";

import { PasswordResetScreen } from "#src/components/accounts/password-reset-screen";

export const Route = createFileRoute("/password-resets/$token/")({
  component: PasswordReset,
});

function PasswordReset() {
  const { token } = Route.useParams();
  return <PasswordResetScreen token={token} />;
}
