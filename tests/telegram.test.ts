import { expect, test } from "vitest";
import { ofertasDe } from "@/lib/coletor";
import { interpretar } from "@/lib/parser";
import { lerPaginaHtml, usernameDe } from "@/lib/telegram";

const HTML = `
<div class="tgme_channel_info_header_title"><span dir="auto">Fraguas84 Promoções</span></div>
<div class="tgme_widget_message_wrap"><div class="tgme_widget_message text_not_supported_wrap js-widget_message" data-post="Fraguas84Oficial/34643">
 <a class="tgme_widget_message_photo_wrap" style="width:800px;background-image:url('https://cdn4.telesco.pe/file/abc.jpg')"></a>
 <div class="tgme_widget_message_text js-message_text" dir="auto">⚡ Processador AMD Ryzen 7 5700X<br/><br/>💳 R$ 925 com cupom: D1AD0SP41S<br/><br/>✨ Link do produto:<br/><a href="https://aoferta.net/00ABC-Kabum" target="_blank">https://aoferta.net/00ABC-Kabum</a><br/><br/>(anuncio)</div>
 <div class="tgme_widget_message_footer"><a class="tgme_widget_message_date" href="https://t.me/Fraguas84Oficial/34643"><time datetime="2026-10-17T23:54:00+00:00" class="time">20:54</time></a></div>
</div></div>
<div class="tgme_widget_message_wrap"><div class="tgme_widget_message js-widget_message" data-post="Fraguas84Oficial/34644">
 <div class="tgme_widget_message_text js-message_text">Aviso: cuidado com golpes!</div>
 <a class="tgme_widget_message_date"><time datetime="2026-10-18T02:42:00+00:00">23:42</time></a>
</div></div>
`;

test("lê o HTML da prévia t.me/s", () => {
  const { titulo, mensagens } = lerPaginaHtml(HTML);
  expect(titulo).toBe("Fraguas84 Promoções");
  expect(mensagens.map((m) => m.id)).toEqual([34643, 34644]);
  const m = mensagens[0];
  expect(m.imagem).toBe("https://cdn4.telesco.pe/file/abc.jpg");
  expect(m.links).toEqual(["https://aoferta.net/00ABC-Kabum"]);
  const d = interpretar(m.texto, m.links);
  expect([d.preco, d.cupom, d.loja, d.categoria]).toEqual([925, "D1AD0SP41S", "KaBuM", "Processador"]);
  expect(d.titulo).toBe("Processador AMD Ryzen 7 5700X");
  expect(ofertasDe(mensagens, null).map((o) => o.m.id)).toEqual([34643]); // o aviso não vira oferta
});

test("entende o link do canal colado de vários jeitos", () => {
  for (const e of ["https://t.me/pichauofertas", "t.me/s/pichauofertas", "@pichauofertas", "pichauofertas",
    "https://t.me/pichauofertas/12345", "  https://telegram.me/pichauofertas?x=1 "]) {
    expect(usernameDe(e), e).toBe("pichauofertas");
  }
  for (const e of ["", "abc", "https://exemplo.com/canal", "t.me/+AbCdEf123", "@1canal"]) expect(usernameDe(e), e).toBeNull();
});
