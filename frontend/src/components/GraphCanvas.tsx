"use client";

import { useEffect, useRef, useState } from "react";
import type { Core } from "cytoscape";
import type { GraphEdge, GraphNode } from "@/lib/api";
import { useTheme } from "@/lib/theme";

type StyleRule = { selector: string; style: Record<string, unknown> };

function buildStyle(dark: boolean): StyleRule[] {
  return [
    {
      selector: "node",
      style: {
        "background-color": dark ? "#1d3247" : "#e8f3fc",
        "border-width": 1.4,
        "border-color": dark ? "#3b9ef0" : "#1b8ce8",
        width: "data(size)",
        height: "data(size)",
        label: "",
        "font-size": 9.5,
        "font-family": "Geist Mono, ui-monospace, Consolas, monospace",
        color: dark ? "#fafafa" : "#18181b",
        "text-valign": "bottom",
        "text-margin-y": 4,
        "text-outline-width": 2.5,
        "text-outline-color": dark ? "#1c1c1f" : "#ffffff",
        "transition-property": "opacity, border-color, border-width",
        "transition-duration": 180,
      },
    },
    {
      selector: 'node[kind = "user"]',
      style: {
        shape: "diamond",
        "background-color": dark ? "#3a1b2e" : "#fce7f3",
        "border-color": dark ? "#f43d93" : "#ef0c78",
      },
    },
    {
      selector: "node[alerts > 0]",
      style: {
        "border-color": dark ? "#ef4444" : "#dc2626",
        "border-width": 2.6,
        label: "data(label)",
      },
    },
    {
      selector: "node.hover, node:selected, node.focus",
      style: {
        label: "data(label)",
        "border-width": 3,
        "border-color": dark ? "#fafafa" : "#18181b",
        "z-index": 20,
      },
    },
    {
      selector: "edge",
      style: {
        width: "data(width)",
        "line-color": dark ? "#3f3f46" : "#d4d4d8",
        "target-arrow-color": dark ? "#3f3f46" : "#d4d4d8",
        "target-arrow-shape": "triangle",
        "arrow-scale": 0.72,
        "curve-style": "bezier",
        opacity: 0.9,
        "transition-property": "opacity, line-color",
        "transition-duration": 180,
      },
    },
    {
      selector: 'edge[relation = "identity"]',
      style: {
        "line-style": "dashed",
        "line-color": dark ? "#a855f7" : "#c084fc",
        "target-arrow-color": dark ? "#a855f7" : "#c084fc",
        opacity: 0.6,
      },
    },
    {
      selector: "edge[alerts > 0]",
      style: {
        "line-color": dark ? "#ef4444" : "#dc2626",
        "target-arrow-color": dark ? "#ef4444" : "#dc2626",
        opacity: 1,
        "z-index": 10,
        width: 3,
      },
    },
    {
      selector: "edge[ground_truth > 0].truth",
      style: {
        "line-color": dark ? "#f43d93" : "#ef0c78",
        "target-arrow-color": dark ? "#f43d93" : "#ef0c78",
        width: 3.2,
        opacity: 1,
        "z-index": 11,
      },
    },
    {
      selector: "edge:selected",
      style: {
        "line-color": dark ? "#fafafa" : "#18181b",
        "target-arrow-color": dark ? "#fafafa" : "#18181b",
        width: 3.5,
      },
    },
    { selector: ".faded", style: { opacity: 0.1 } },
  ];
}

export interface GraphCanvasProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  showIdentity: boolean;
  highlightSuspicious: boolean;
  showTruth?: boolean;
  selectedId: string | null;
  fitKey: string;
  onSelectNode: (id: string) => void;
  onSelectEdge: (id: string) => void;
  onClear: () => void;
}

export function GraphCanvas(props: GraphCanvasProps) {
  const { nodes, edges, showIdentity, highlightSuspicious, showTruth = false, selectedId, fitKey } = props;
  const { resolved } = useTheme();
  const container = useRef<HTMLDivElement>(null);
  const cy = useRef<Core | null>(null);
  const handlers = useRef(props);
  handlers.current = props;
  const lastFit = useRef<string>("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let disposed = false;
    void (async () => {
      const cytoscape = (await import("cytoscape")).default;
      if (disposed || !container.current) return;
      const instance = cytoscape({
        container: container.current,
        elements: [],
        style: buildStyle(resolved === "dark") as never,
        wheelSensitivity: 0.25,
        minZoom: 0.1,
        maxZoom: 5,
        boxSelectionEnabled: false,
      });
      instance.on("tap", "node", (event) => handlers.current.onSelectNode(event.target.id()));
      instance.on("tap", "edge", (event) => handlers.current.onSelectEdge(event.target.id()));
      instance.on("tap", (event) => {
        if (event.target === instance) handlers.current.onClear();
      });
      instance.on("mouseover", "node", (event) => event.target.addClass("hover"));
      instance.on("mouseout", "node", (event) => event.target.removeClass("hover"));
      cy.current = instance;
      setReady(true);
    })();
    return () => {
      disposed = true;
      cy.current?.destroy();
      cy.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!cy.current) return;
    cy.current.style(buildStyle(resolved === "dark") as never);
  }, [resolved, ready]);

  // Sync elements, keeping existing positions so refreshes do not jump.
  useEffect(() => {
    const instance = cy.current;
    if (!instance) return;
    const keptNodes = showIdentity ? nodes : nodes.filter((n) => n.kind === "host");
    const keptIds = new Set(keptNodes.map((n) => n.id));
    const keptEdges = edges.filter(
      (e) => (showIdentity || e.relation === "movement") && keptIds.has(e.source) && keptIds.has(e.target),
    );
    const maxEvents = Math.max(1, ...keptNodes.map((n) => n.events ?? 1));
    const wanted = new Set<string>([...keptIds, ...keptEdges.map((e) => e.id)]);
    const added: string[] = [];

    instance.batch(() => {
      instance.elements().forEach((element) => {
        if (!wanted.has(element.id())) element.remove();
      });
      for (const node of keptNodes) {
        const data = {
          id: node.id,
          label: node.label,
          kind: node.kind,
          events: node.events ?? 1,
          alerts: node.alerts ?? 0,
          size: 11 + 30 * Math.sqrt((node.events ?? 1) / maxEvents),
        };
        const existing = instance.getElementById(node.id);
        if (existing.nonempty()) existing.data(data);
        else {
          instance.add({ group: "nodes", data });
          added.push(node.id);
        }
      }
      for (const edge of keptEdges) {
        const data = { ...edge, width: 0.8 + Math.min(5, Math.log2(1 + edge.events)) };
        const existing = instance.getElementById(edge.id);
        if (existing.nonempty()) existing.data(data);
        else instance.add({ group: "edges", data });
      }
    });

    for (const id of added) {
      const node = instance.getElementById(id);
      const anchor = node.neighborhood("node").filter((n) => !added.includes(n.id())).first();
      if (anchor.nonempty()) {
        const box = anchor.boundingBox({});
        const x = (box.x1 + box.x2) / 2;
        const y = (box.y1 + box.y2) / 2;
        node.position({ x: x + (Math.random() - 0.5) * 60, y: y + (Math.random() - 0.5) * 60 });
      }
    }

    const refit = lastFit.current !== fitKey;
    if (added.length || refit) {
      instance
        .layout({
          name: "cose",
          animate: !refit,
          animationDuration: 400,
          randomize: refit,
          fit: refit,
          padding: 52,
          nodeRepulsion: () => 14000,
          idealEdgeLength: () => 70,
          numIter: 700,
        } as never)
        .run();
      lastFit.current = fitKey;
    }
  }, [nodes, edges, showIdentity, fitKey, ready]);

  useEffect(() => {
    const instance = cy.current;
    if (!instance) return;
    instance.batch(() => {
      instance.elements().removeClass("faded focus truth");
      if (showTruth) instance.edges("[ground_truth > 0]").addClass("truth");
      if (highlightSuspicious) {
        const suspicious = instance.edges("[alerts > 0]");
        instance.elements().addClass("faded");
        suspicious.removeClass("faded");
        suspicious.connectedNodes().removeClass("faded");
      }
      instance.elements(":selected").unselect();
      if (selectedId) {
        const element = instance.getElementById(selectedId);
        if (element.nonempty()) {
          element.select();
          if (element.isNode()) element.neighborhood().removeClass("faded").addClass("focus");
        }
      }
    });
  }, [highlightSuspicious, showTruth, selectedId, nodes, edges, showIdentity, ready]);

  return (
    <div className="relative h-full w-full">
      <div ref={container} className="absolute inset-0" />
      <div className="pointer-events-none absolute bottom-2.5 left-2.5 flex gap-1.5">
        {[
          ["+", "Zoom in", () => cy.current?.zoom({ level: (cy.current?.zoom() ?? 1) * 1.25, renderedPosition: center(cy.current) })],
          ["−", "Zoom out", () => cy.current?.zoom({ level: (cy.current?.zoom() ?? 1) / 1.25, renderedPosition: center(cy.current) })],
          ["Fit", "Fit graph to view", () => cy.current?.fit(undefined, 52)],
        ].map(([label, aria, action]) => (
          <button
            key={label as string}
            type="button"
            aria-label={aria as string}
            onClick={action as () => void}
            className="btn pointer-events-auto h-7 min-w-7 rounded-lg px-2 text-xs text-muted-foreground hover:text-foreground"
          >
            {label as string}
          </button>
        ))}
      </div>
    </div>
  );
}

function center(instance: Core | null) {
  if (!instance) return { x: 0, y: 0 };
  return { x: instance.width() / 2, y: instance.height() / 2 };
}
