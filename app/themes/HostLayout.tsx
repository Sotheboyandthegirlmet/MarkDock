import { Fragment, type ReactNode } from "react";
import type { Layout } from "./layouts";

export function arrange(layout: Layout | undefined, fields: Record<string, ReactNode>): ReactNode {
  if (!layout) return Object.entries(fields).map(([key, child]) => <Fragment key={key}>{child}</Fragment>);
  return layout.map((node, i) => {
    if (node.kind === "slot") return <Fragment key={node.name}>{fields[node.name]}</Fragment>;
    if (node.kind === "rule") return <hr className="md-rule" key={i} />;
    return <div className={node.kind === "row" ? "md-row fields" : "md-" + node.kind} key={i}>{arrange(node.children, fields)}</div>;
  });
}
