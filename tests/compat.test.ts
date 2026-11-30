import { expect, test } from "vitest";
import { extrairSpecs, nivelCom, resumoSpecs, verificar, type ItemPC, type Nivel } from "@/lib/compat";

const it = (titulo: string, categoria: string): ItemPC => ({ titulo, categoria });
const KIT = it("Kit Upgrade Ryzen 7 5700X + Placa-Mãe A520", "Kit CPU + placa");
const R5_5500 = it("Processador AMD Ryzen 5 5500, 6-Core, 12-Threads, AM4 Novo S/Caixa", "Processador");
const R5_8400F = it("Processador AMD Ryzen 5 8400F (AM5/ 6 Cores/ Sem Vídeo/Com Cooler)", "Processador");
const B650 = it("Placa Mãe Asus B650M-AYW WiFi, DDR5, Socket AMD AM5, M-ATX", "Placa-mãe");
const B760_D4 = it("Placa Mãe Gigabyte B760M D3HP DDR4 LGA 1700", "Placa-mãe");
const B760 = it("Placa-mãe Msi Pro B760m-p Lga1700 Micro Atx", "Placa-mãe");
const I5 = it("Processador Intel Core i5-12400F 2.5GHz LGA1700", "Processador");
const DDR4 = it("Memória RAM HyperX DDR4 8GB 3200MHz", "Memória RAM");
const DDR5 = it("Memória RAM Kingston Fury Beast DDR5 16GB 5600MHz", "Memória RAM");
const SODIMM = it("Memória Notebook DDR4 8GB 3200 SODIMM", "Memória RAM");
const RTX5060 = it("Placa De Vídeo Gigabyte Rtx 5060 Eagle Max Oc 8GB Gddr7", "Placa de vídeo");
const RTX5070TI = it("Placa de Vídeo ASUS RTX 5070 Ti 16GB", "Placa de vídeo");
const F750 = it("Fonte Cooler Master MWE Gold 750 V3 750W 80 Plus Gold", "Fonte");
const F400 = it("Fonte Genérica 400W", "Fonte");
const GAB_MINI = it("Gabinete Gamer Mancer CV450, Mini-Tower, Lateral de Vidro", "Gabinete");
const GAB_MID = it("Gabinete Gamer Mancer CV300, Mid-Tower, Lateral de Vidro", "Gabinete");
const ATX = it("Placa Mae Msi B550 Tomahawk ATX DDR4", "Placa-mãe");
const COOLER = it("Cooler Para Processador Pichau Falcon ARGB 120mm", "Cooler");

const tem = (itens: ItemPC[], nivel: Nivel, trecho: string) =>
  verificar(itens).some((r) => r.nivel === nivel && r.msg.includes(trecho));
const specs = (i: ItemPC) => extrairSpecs(i.titulo, i.categoria);

test("specs", () => {
  const [cpu, placa] = specs(KIT);
  expect([cpu.socket, cpu.igpu, cpu.cooler_incluso]).toEqual(["AM4", false, false]);
  expect([placa.chipset, placa.ddr]).toEqual(["A520", "DDR4"]);
  expect(resumoSpecs(B650.titulo, B650.categoria)).toEqual(["AM5", "DDR5", "Micro-ATX"]);
  expect(resumoSpecs(B760_D4.titulo, B760_D4.categoria).slice(0, 2)).toEqual(["LGA1700", "DDR4"]);
  expect(resumoSpecs(B760.titulo, B760.categoria).slice(0, 2)).toEqual(["LGA1700", "DDR4/5?"]);
  expect(specs(R5_8400F)[0].cooler_incluso).toBe(true);
  expect(specs(R5_5500)[0].cooler_incluso).toBe(false); // "S/Caixa"
  expect(specs(I5)[0].socket).toBe("LGA1700");
  expect(specs(RTX5070TI)[0].consumo).toBe(300); // não confundir com a 5070
  expect(specs(RTX5060)[0].consumo).toBe(145);
  expect(specs(GAB_MINI)[0].formato_max).toBe("matx");
  expect(specs(GAB_MID)[0].formato_max).toBe("atx");
});

test("regras", () => {
  expect(tem([R5_5500, B650], "erro", "não encaixam")).toBe(true);
  expect(tem([KIT, DDR5], "erro", "DDR5")).toBe(true);
  expect(tem([KIT, DDR4], "ok", "DDR4")).toBe(true);
  expect(tem([B760, DDR4], "aviso", "DDR4 e DDR5")).toBe(true);
  expect(tem([SODIMM], "erro", "notebook")).toBe(true);
  expect(tem([KIT], "erro", "não tem vídeo integrado")).toBe(true);
  expect(tem([KIT, RTX5060], "erro", "vídeo integrado")).toBe(false);
  expect(tem([KIT], "aviso", "não vem com cooler")).toBe(true);
  expect(tem([KIT, COOLER], "aviso", "cooler")).toBe(false);
  expect(tem([KIT, RTX5060, F400], "aviso", "no limite") || tem([KIT, RTX5060, F400], "erro", "")).toBe(true);
  expect(tem([KIT, RTX5070TI, F400], "erro", "só 400W")).toBe(true);
  expect(tem([KIT, RTX5060, F750], "ok", "dá conta")).toBe(true);
  expect(tem([ATX, GAB_MINI], "erro", "só aceita até Micro-ATX")).toBe(true);
  expect(tem([B650, GAB_MID], "ok", "cabe")).toBe(true);
  expect(tem([KIT], "aviso", "BIOS")).toBe(false); // A520 já suporta Ryzen 5000
});

test("nivelCom", () => {
  const pc = [KIT, DDR4];
  expect(nivelCom(pc, DDR5)).toBe("erro");
  expect(nivelCom(pc, F750)).toBe("ok");
  expect(["erro", "aviso"]).toContain(nivelCom(pc, B650));
  expect(nivelCom([], R5_5500)).toBeNull(); // falta de GPU não é "incompatível"
  expect(nivelCom([B650], R5_5500)).toBe("erro");
});

test("chipset colado nas letras do modelo", () => {
  const placa = (titulo: string) => extrairSpecs(titulo, "Placa-mãe")[0];
  const casos: [string, Partial<ReturnType<typeof placa>>][] = [
    ["Placa Mãe Asus Tuf Gaming A620am-Plus Wifi, Amd Am5, M-Atx, Ddr5", { chipset: "A620", socket: "AM5", ddr: "DDR5", formato: "matx" }],
    ["Placa Mãe Asus Prime A620AM-K, Chipset A620A, AMD AM5, DDR5", { chipset: "A620", socket: "AM5", formato: "matx" }],
    ["Placa Mãe ASROCK AM5 A620AM PRO RS M-ATX 4XDDR5 256GB", { chipset: "A620", socket: "AM5", formato: "matx" }],
    ["Placa-Mãe Biostar H610MHP 2.0 Intel LGA 1700 DDR4", { chipset: "H610", socket: "LGA1700", ddr: "DDR4", formato: "matx" }],
    ["Placa-mãe MSI B760 Gaming Plus WiFi 4xDDR4 ATX", { chipset: "B760", ddr: "DDR4", formato: "atx" }],
    ["Placa Mãe Gigabyte X670E Aorus Master", { chipset: "X670E", socket: "AM5" }],
    ["Placa Mãe Asus B650M-AYW WiFi, DDR5, AM5", { chipset: "B650", formato: "matx" }],
  ];
  for (const [titulo, esperado] of casos) expect(placa(titulo), titulo).toMatchObject(esperado);
  // "B760 Gaming": o "m" de gaming não pode virar Micro-ATX
  expect(placa("Placa-mãe MSI B760 Gaming Plus WiFi DDR4").formato).toBeNull();
  // kit: a placa é reconhecida mesmo com outro código antes
  expect(resumoSpecs("Kit Upgrade Ryzen 5 7600 + Placa Mãe Asus A620AM-K", "Kit CPU + placa")).toContain("Micro-ATX");
});
