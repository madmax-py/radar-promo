import { Pool, types } from "pg";

// COUNT(*) e afins vêm como bigint (string no pg). Os números do site cabem em um Number.
types.setTypeParser(types.builtins.INT8, (v) => parseInt(v, 10));

const g = globalThis as unknown as { __radarPool?: Pool };

/** Pool único (o next dev recarrega os módulos, então guardamos no globalThis). */
export function pool(): Pool {
  if (!g.__radarPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("Defina DATABASE_URL no arquivo .env.local (veja o .env.exemplo).");
    g.__radarPool = new Pool({ connectionString: url, max: 10 });
  }
  return g.__radarPool;
}

export async function query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const r = await pool().query(sql, params);
  return r.rows as T[];
}

export async function um<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
  return (await query<T>(sql, params))[0] ?? null;
}
