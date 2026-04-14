import { entityStore } from "../stores/entityStore";
import type { EntityPosition } from "../types/entities";
import { useAlertStore } from "../stores/alertStore";
import type { BriefingResult } from "../analysis/types";

interface WorkerOut {
  type: "positions";
  positions: EntityPosition[];
}

let eventSource: EventSource | null = null;
let adsbWorker: Worker | null = null;
let satWorker: Worker | null = null;
let earthquakeWorker: Worker | null = null;
let fireWorker: Worker | null = null;
let maritimeWorker: Worker | null = null;
let eventWorker: Worker | null = null;
let jammingWorker: Worker | null = null;
let outageWorker: Worker | null = null;
let airspaceWorker: Worker | null = null;
let financialWorker: Worker | null = null;
let vbdWorker: Worker | null = null;

function onWorkerMessage(e: MessageEvent<WorkerOut>): void {
  entityStore.getState().updateBatch(e.data.positions);
}

/** Start SSE connection and wire up web workers. */
export function startSSE(): void {
  if (eventSource) return;

  // Create workers
  adsbWorker = new Worker(
    new URL("../workers/adsbWorker.ts", import.meta.url),
    { type: "module" },
  );
  satWorker = new Worker(
    new URL("../workers/satelliteWorker.ts", import.meta.url),
    { type: "module" },
  );
  earthquakeWorker = new Worker(
    new URL("../workers/earthquakeWorker.ts", import.meta.url),
    { type: "module" },
  );
  fireWorker = new Worker(
    new URL("../workers/fireWorker.ts", import.meta.url),
    { type: "module" },
  );
  maritimeWorker = new Worker(
    new URL("../workers/maritimeWorker.ts", import.meta.url),
    { type: "module" },
  );
  eventWorker = new Worker(
    new URL("../workers/eventWorker.ts", import.meta.url),
    { type: "module" },
  );
  jammingWorker = new Worker(
    new URL("../workers/jammingWorker.ts", import.meta.url),
    { type: "module" },
  );
  outageWorker = new Worker(
    new URL("../workers/outageWorker.ts", import.meta.url),
    { type: "module" },
  );
  airspaceWorker = new Worker(
    new URL("../workers/airspaceWorker.ts", import.meta.url),
    { type: "module" },
  );
  financialWorker = new Worker(
    new URL("../workers/financialWorker.ts", import.meta.url),
    { type: "module" },
  );
  vbdWorker = new Worker(
    new URL("../workers/vbdWorker.ts", import.meta.url),
    { type: "module" },
  );

  // All workers → store (same output format)
  adsbWorker.onmessage = onWorkerMessage;
  satWorker.onmessage = onWorkerMessage;
  earthquakeWorker.onmessage = onWorkerMessage;
  fireWorker.onmessage = onWorkerMessage;
  maritimeWorker.onmessage = onWorkerMessage;
  eventWorker.onmessage = onWorkerMessage;
  jammingWorker.onmessage = onWorkerMessage;
  outageWorker.onmessage = onWorkerMessage;
  airspaceWorker.onmessage = onWorkerMessage;
  financialWorker.onmessage = onWorkerMessage;
  vbdWorker.onmessage = onWorkerMessage;

  // SSE → workers
  eventSource = new EventSource("/sse/stream");

  eventSource.addEventListener("aircraft", (e) => {
    try {
      const data = JSON.parse(e.data) as { aircraft: unknown[] };
      adsbWorker?.postMessage({ type: "parse", aircraft: data.aircraft });
    } catch {
      console.warn("[sse] failed to parse aircraft event");
    }
  });

  eventSource.addEventListener("satellites", (e) => {
    try {
      const data = JSON.parse(e.data) as { omm: unknown[] };
      satWorker?.postMessage({ type: "load-omm", omm: data.omm });
    } catch {
      console.warn("[sse] failed to parse satellites event");
    }
  });

  eventSource.addEventListener("earthquakes", (e) => {
    try {
      const data = JSON.parse(e.data) as { earthquakes: unknown[] };
      earthquakeWorker?.postMessage({ type: "parse", earthquakes: data.earthquakes });
    } catch {
      console.warn("[sse] failed to parse earthquakes event");
    }
  });

  eventSource.addEventListener("fires", (e) => {
    try {
      const data = JSON.parse(e.data) as { fires: unknown[] };
      fireWorker?.postMessage({ type: "parse", fires: data.fires });
    } catch {
      console.warn("[sse] failed to parse fires event");
    }
  });

  eventSource.addEventListener("maritime", (e) => {
    try {
      const data = JSON.parse(e.data) as { vessels: unknown[] };
      // Full snapshot — clear old maritime entities, worker will upsert new ones
      entityStore.getState().removeByLayer("maritime");
      if (data.vessels.length > 0) {
        maritimeWorker?.postMessage({ type: "parse", vessels: data.vessels });
      }
    } catch {
      console.warn("[sse] failed to parse maritime event");
    }
  });

  eventSource.addEventListener("events", (e) => {
    try {
      const data = JSON.parse(e.data) as { events: unknown[] };
      eventWorker?.postMessage({ type: "parse", events: data.events });
    } catch {
      console.warn("[sse] failed to parse events event");
    }
  });

  eventSource.addEventListener("jamming", (e) => {
    try {
      const data = JSON.parse(e.data) as { zones: unknown[] };
      jammingWorker?.postMessage({ type: "parse", zones: data.zones });
    } catch {
      console.warn("[sse] failed to parse jamming event");
    }
  });

  eventSource.addEventListener("outages", (e) => {
    try {
      const data = JSON.parse(e.data) as { outages: unknown[] };
      outageWorker?.postMessage({ type: "parse", outages: data.outages });
    } catch {
      console.warn("[sse] failed to parse outages event");
    }
  });

  eventSource.addEventListener("airspace", (e) => {
    try {
      const data = JSON.parse(e.data) as { tfrs: unknown[] };
      airspaceWorker?.postMessage({ type: "parse", tfrs: data.tfrs });
    } catch {
      console.warn("[sse] failed to parse airspace event");
    }
  });

  eventSource.addEventListener("financial", (e) => {
    try {
      const data = JSON.parse(e.data) as { financial: unknown[] };
      financialWorker?.postMessage({ type: "parse", financial: data.financial });
    } catch {
      console.warn("[sse] failed to parse financial event");
    }
  });

  eventSource.addEventListener("vbd", (e) => {
    try {
      const data = JSON.parse(e.data) as { vbd: unknown[] };
      vbdWorker?.postMessage({ type: "parse", vbd: data.vbd });
    } catch {
      console.warn("[sse] failed to parse vbd event");
    }
  });

  eventSource.addEventListener("analysis_alert", (e) => {
    try {
      const data = JSON.parse(e.data) as { result: BriefingResult };
      if (data.result) {
        useAlertStore.getState().addAlert(data.result);
      }
    } catch {
      console.warn("[sse] failed to parse analysis_alert event");
    }
  });

  eventSource.onerror = () => {
    console.warn("[sse] connection error, will auto-reconnect");
  };

  eventSource.onopen = () => {
    console.log("[sse] connected");
  };
}

/** Request satellite re-propagation for a given time. */
export function propagateSatellites(timestampMs: number): void {
  satWorker?.postMessage({ type: "propagate", timestampMs });
}

/** Stop SSE and terminate workers. */
export function stopSSE(): void {
  eventSource?.close();
  eventSource = null;
  const workers = [
    adsbWorker, satWorker, earthquakeWorker, fireWorker,
    maritimeWorker, eventWorker, jammingWorker, outageWorker, airspaceWorker,
    financialWorker, vbdWorker,
  ];
  for (const w of workers) w?.terminate();
  adsbWorker = satWorker = earthquakeWorker = fireWorker =
    maritimeWorker = eventWorker = jammingWorker = outageWorker = airspaceWorker =
    financialWorker = vbdWorker = null;
}
