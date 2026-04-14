/** SSE message envelope sent by the aggregation server. */
export interface SSEMessage<T = unknown> {
  type: "aircraft" | "satellites";
  timestamp: number;
  data: T;
}
