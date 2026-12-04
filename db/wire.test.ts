import net from "node:net";
import type { AddressInfo } from "node:net";

import postgres from "postgres";
import { afterEach, describe, expect, it } from "vitest";

/**
 * A Postgres that answers every query "OK" a moment later, and records what
 * reached it and whether a query arrived while another was still unanswered.
 */
type Wire = { port: number; log: string[]; pipelined: () => number; close: () => Promise<void> };

function frame(type: string, body: Buffer): Buffer {
  const out = Buffer.alloc(5 + body.length);
  out.write(type, 0);
  out.writeInt32BE(4 + body.length, 1);
  body.copy(out, 5);
  return out;
}

const empty = Buffer.alloc(0);

async function wire(): Promise<Wire> {
  const log: string[] = [];
  const sockets = new Set<net.Socket>();
  let connections = 0;
  let pipelined = 0;
  const server = net.createServer((socket) => {
    sockets.add(socket);
    const id = (connections += 1);
    let started = false;
    let pending = 0;
    let inTransaction = false;
    let buffer = Buffer.alloc(0);
    socket.on("data", (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        if (!started) {
          if (buffer.length < 4 || buffer.length < buffer.readInt32BE(0)) return;
          buffer = buffer.subarray(buffer.readInt32BE(0));
          started = true;
          socket.write(Buffer.concat([frame("R", Buffer.from([0, 0, 0, 0])), frame("Z", Buffer.from("I"))]));
          continue;
        }
        if (buffer.length < 5 || buffer.length < 1 + buffer.readInt32BE(1)) return;
        const length = buffer.readInt32BE(1);
        const type = String.fromCharCode(buffer[0]);
        const text = buffer.toString("utf8", 5, 1 + length);
        buffer = buffer.subarray(1 + length);
        // A simple query is "Q"; the driver's own `commit` and `rollback` come
        // as parse ("P") … sync ("S"), answered once the sync arrives.
        if (type === "Q" || type === "P") {
          const query = type === "Q" ? text.slice(0, -1) : text.slice(1, text.indexOf("\0", 1));
          if (pending > 0) pipelined += 1;
          pending += 1;
          log.push(`${id}:${query.trim()}${inTransaction ? " [in transaction]" : ""}`);
          if (/^begin/i.test(query)) inTransaction = true;
          if (/^(commit|rollback)/i.test(query)) inTransaction = false;
        }
        if (type !== "Q" && type !== "S") continue;
        const described =
          type === "S"
            ? [frame("1", empty), frame("t", Buffer.from([0, 0])), frame("n", empty), frame("2", empty)]
            : [];
        const state = inTransaction ? "T" : "I";
        setTimeout(() => {
          pending -= 1;
          socket.write(Buffer.concat([...described, frame("C", Buffer.from("OK\0")), frame("Z", Buffer.from(state))]));
        }, 5);
      }
    });
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => sockets.delete(socket));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    port: (server.address() as AddressInfo).port,
    log,
    pipelined: () => pipelined,
    close: () =>
      new Promise((resolve) => {
        sockets.forEach((socket) => socket.destroy());
        server.close(() => resolve());
      }),
  };
}

// The options `db/index.ts` connects with, against the wire above.
function connect(port: number, max: number): postgres.Sql {
  return postgres({
    host: "127.0.0.1",
    port,
    user: "u",
    database: "d",
    max,
    prepare: false,
    fetch_types: false,
    ...({ max_pipeline: 0 } as object),
  });
}

describe("the driver, with pipelining off", () => {
  let server: Wire | null = null;
  let sql: postgres.Sql | null = null;

  afterEach(async () => {
    await sql?.end({ timeout: 1 });
    await server?.close();
    server = sql = null;
  });

  // Unpatched, the driver reserves a transaction's connection only on the
  // far side of its pipeline check: with pipelining off `begin` went out, the
  // callback threw, and the connection went back to the pool mid-transaction.
  // patches/postgres@3.4.9.patch moves the reservation first.
  it("runs a transaction on one connection and closes it", async () => {
    server = await wire();
    sql = connect(server.port, 1);
    await sql.begin(async (tx) => {
      await tx.unsafe("select 1");
      await tx.unsafe("select 2");
    });
    await sql.unsafe("select 3");
    expect(server.log).toEqual([
      "1:begin",
      "1:select 1 [in transaction]",
      "1:select 2 [in transaction]",
      "1:commit [in transaction]",
      "1:select 3",
    ]);
  });

  it("rolls back a transaction that throws, and the pool goes on", async () => {
    server = await wire();
    sql = connect(server.port, 1);
    await expect(
      sql.begin(async (tx) => {
        await tx.unsafe("select 1");
        throw new Error("no");
      })
    ).rejects.toThrow("no");
    await sql.unsafe("select 2");
    expect(server.log.slice(-2)).toEqual(["1:rollback [in transaction]", "1:select 2"]);
  });

  it("never writes a query to a connection still waiting on one, transactions included", async () => {
    server = await wire();
    sql = connect(server.port, 3);
    const client = sql;
    await Promise.all([
      ...Array.from({ length: 20 }, (_, i) => client.unsafe(`select ${i}`)),
      ...Array.from({ length: 6 }, () =>
        client.begin((tx) => Promise.all([tx.unsafe("select 'a'"), tx.unsafe("select 'b'")]))
      ),
    ]);
    expect(server.pipelined()).toBe(0);
    expect(server.log.filter((line) => line.endsWith("begin"))).toHaveLength(6);
    expect(server.log.filter((line) => /:commit/.test(line))).toHaveLength(6);
    expect(server.log.filter((line) => /select \d+ \[in transaction\]/.test(line))).toEqual([]);
  });
});
