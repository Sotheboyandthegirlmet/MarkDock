import { cookies } from "next/headers";
import { cache } from "react";
import { authenticated } from "./store";

// The startup cover and board must use the same session decision for this request.
export const currentAdmin = cache(async () => authenticated((await cookies()).get("nav_session")?.value));
