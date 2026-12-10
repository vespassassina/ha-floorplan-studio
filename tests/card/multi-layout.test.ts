import { describe, expect, it } from "vitest";
import { loadShared, type Conn } from "../../src/card/load";

describe("S144 multi-layout card websocket loading", () => {
  it("omits layout_id for default and passes layout_id for secondary layouts with independent inflight deduplication", async () => {
    const calls: Record<string, unknown>[] = [];
    const resolvers: Array<(v: { layout: unknown }) => void> = [];
    const conn: Conn = {
      sendMessagePromise: (<T,>(msg: Record<string, unknown>) => {
        calls.push(msg);
        return new Promise<T>((resolve) => {
          resolvers.push(resolve as (v: { layout: unknown }) => void);
        });
      }) as Conn["sendMessagePromise"],
    };

    const pDef1 = loadShared(conn);
    const pDef2 = loadShared(conn, "default");
    const pGuest1 = loadShared(conn, "guest_house");
    const pGuest2 = loadShared(conn, "guest_house");

    expect(pDef1).toBe(pDef2);
    expect(pGuest1).toBe(pGuest2);
    expect(pDef1).not.toBe(pGuest1);
    expect(calls).toEqual([
      { type: "floorplan_studio/load" },
      { type: "floorplan_studio/load", layout_id: "guest_house" },
    ]);

    resolvers[0]!({ layout: { id: "main" } });
    resolvers[1]!({ layout: { id: "guest" } });
    expect(await pDef1).toEqual({ layout: { id: "main" } });
    expect(await pGuest1).toEqual({ layout: { id: "guest" } });
  });
});
