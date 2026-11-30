import { expect, test } from "vitest";
import { ipDe } from "@/lib/acessos";

const req = (h: Record<string, string>) => new Request("http://localhost/api/ofertas", { headers: h });

test("fora do Vercel vale o último IP do x-forwarded-for (o que o proxy acrescentou)", () => {
  expect(ipDe(req({ "x-forwarded-for": "1.1.1.1, 203.0.113.7" }), false)).toBe("203.0.113.7");
  expect(ipDe(req({ "x-forwarded-for": "203.0.113.7" }), false)).toBe("203.0.113.7");
});

test("fora do Vercel ignora os cabeçalhos que o cliente pode inventar", () => {
  const h = { "x-vercel-forwarded-for": "9.9.9.9", "x-real-ip": "8.8.8.8", "x-forwarded-for": "203.0.113.7" };
  expect(ipDe(req(h), false)).toBe("203.0.113.7");
});

test("no Vercel usa o x-vercel-forwarded-for", () => {
  expect(ipDe(req({ "x-vercel-forwarded-for": "203.0.113.7", "x-forwarded-for": "1.1.1.1" }), true)).toBe("203.0.113.7");
  expect(ipDe(req({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }), true)).toBe("203.0.113.7");
});

test("sem cabeçalho nenhum vira 'local'", () => {
  expect(ipDe(req({}), false)).toBe("local");
  expect(ipDe(req({ "x-forwarded-for": " , " }), false)).toBe("local");
});
