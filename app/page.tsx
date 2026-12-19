import { currentAdmin } from "./session";
import { board } from "./store";
import Navigation from "./Navigation";

export default async function Home() {
  // SQLite returns null-prototype rows, React requires plain objects at this boundary.
  return <Navigation initial={structuredClone(board(await currentAdmin()))} />;
}
