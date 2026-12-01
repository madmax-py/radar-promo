import { Suspense } from "react";
import { Carregando } from "@/components/Pecas";
import { Radar } from "@/components/Radar";
import { carregarInicio } from "@/lib/inicio";

// O "Carregando" sai na hora (parte estática da página); a tela com as ofertas vem logo atrás, no mesmo HTML.
export default function Page() {
  return (
    <Suspense fallback={<Carregando tela />}>
      <Inicio />
    </Suspense>
  );
}

async function Inicio() {
  return <Radar inicial={await carregarInicio()} />;
}
