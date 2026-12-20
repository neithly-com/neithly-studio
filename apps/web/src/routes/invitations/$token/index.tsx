import { createFileRoute } from "@tanstack/react-router";

import { InvitationScreen } from "#src/components/accounts/invitation-screen";

export const Route = createFileRoute("/invitations/$token/")({
  component: Invitation,
});

function Invitation() {
  const { token } = Route.useParams();
  return <InvitationScreen token={token} />;
}
