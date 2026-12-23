import { createFileRoute, redirect } from "@tanstack/react-router";

// The overview of an environment is the page of the environment itself, but the sidebar calls it
// « Dashboard »: the address people guess from that word leads to it instead of « Page not found ».
export const Route = createFileRoute("/projects/$project/environments/$environment/dashboard/")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/projects/$project/environments/$environment",
      params,
      replace: true,
    });
  },
});
