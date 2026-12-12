import { cookies } from "next/headers";
import { authenticated, board } from "./store";
import Navigation from "./Navigation";

export default async function Home() {
  const token = (await cookies()).get("nav_session")?.value;
  // SQLite returns null-prototype rows, React requires plain objects at this boundary.
  return <Navigation initial={structuredClone(board(authenticated(token)))} />;
}
