// Sala: un solo módulo para revisar las góndolas, con dos vistas de los mismos datos.
//  - Mapa (por defecto): plano cenital; al elegir una góndola se ve su ficha y sus alertas.
//  - Lista: tarjetas con buscador y filtros (útil con muchas góndolas o en pantallas chicas).
import { useSearchParams } from "react-router-dom";
import { List, Map as MapIcon } from "lucide-react";
import { MainTemplate } from "../components/templates/MainTemplate";
import { cx } from "../components/ui";
import { ListaGondolas, MapaSala } from "../components/organisms/Sala";
import { usePolling } from "../hooks/polling/usePolling";
import { gondolaService } from "../services/gondola.service";
import { planoService } from "../services/plano.service";

type Vista = "mapa" | "lista";

const SelectorVista = ({ vista, onChange }: { vista: Vista; onChange: (v: Vista) => void }) => (
  <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
    {([["mapa", "Mapa", MapIcon], ["lista", "Lista", List]] as const).map(([v, texto, Icon]) => (
      <button key={v} onClick={() => onChange(v)}
        className={cx("inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-sm font-semibold transition cursor-pointer",
          vista === v ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white" : "text-slate-500 hover:text-slate-800")}>
        <Icon className="h-4 w-4" /> {texto}
      </button>
    ))}
  </div>
);

export const SalaPage = () => {
  const [params, setParams] = useSearchParams();
  const vista: Vista = params.get("vista") === "lista" ? "lista" : "mapa";
  const cambiar = (v: Vista) => setParams(v === "mapa" ? {} : { vista: v }, { replace: true });

  const { datos, refrescar: recargar } = usePolling(async () => {
    const [plano, alertas, gondolas] = await Promise.all([
      planoService.getPlano(), planoService.getAlertas(), gondolaService.getGondolas(),
    ]);
    return { plano, alertas, gondolas };
  }, 3500);

  const ubicadas = datos ? new Set(datos.plano.gondolas.map((g) => g.id)) : null;

  return (
    <MainTemplate
      title="Sala"
      subtitle="Estado en vivo de las góndolas: en el plano de la sala o como lista"
      actions={<SelectorVista vista={vista} onChange={cambiar} />}
    >
      {vista === "mapa"
        ? <MapaSala datos={datos?.plano ?? null} alertas={datos?.alertas ?? []} monitor={datos?.gondolas ?? null} recargar={recargar} />
        : <ListaGondolas gondolas={datos?.gondolas ?? null} ubicadas={ubicadas} />}
    </MainTemplate>
  );
};
