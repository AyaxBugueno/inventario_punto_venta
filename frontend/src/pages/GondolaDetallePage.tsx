// Detalle de una góndola: cámara en vivo + estado del planograma + alertas abiertas
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, BellRing, CheckCircle2, LayoutGrid, PencilRuler, Video } from "lucide-react";
import { MainTemplate } from "../components/templates/MainTemplate";
import {
  Card, CardHeader, Chip, CriticidadChip, EstadoChip, Vacio, cx, claseBoton, minutosTexto,
  CHIP_ESTADO, TEXTO_ACCION, type EstadoZona, type TipoAlerta,
} from "../components/ui";
import { CamaraGondola } from "../components/organisms/Monitor/CamaraGondola";
import { usePolling } from "../hooks/polling/usePolling";
import { gondolaService } from "../services/gondola.service";
import { planoService } from "../services/plano.service";

const SEG_SIN_SENAL = 10;

export const GondolaDetallePage = () => {
  const { gondolaId } = useParams();
  const id = Number(gondolaId);
  const { datos } = usePolling(async () => {
    const [gondolas, alertas] = await Promise.all([gondolaService.getGondolas(), planoService.getAlertas()]);
    return { gondola: gondolas.find((g) => g.id === id) ?? null, alertas: alertas.filter((a) => a.gondola === id) };
  }, 3000, [id]);

  const g = datos?.gondola;
  const senal = !!g?.ultimo_latido && (Date.now() - new Date(g.ultimo_latido).getTime()) / 1000 < SEG_SIN_SENAL;
  const niveles = g ? [...new Set(g.slots.map((s) => s.nivel))].sort((a, b) => a - b) : [];

  return (
    <MainTemplate
      title={g ? `${g.codigo} · ${g.nombre}` : "Góndola"}
      subtitle={g ? `${g.categoria_nombre || "Sin categoría"} · ${g.ubicacion} · planograma v${g.planograma?.version ?? "—"}` : ""}
      actions={
        <>
          <Link to="/sala" className={claseBoton.fantasma}>
            <ArrowLeft className="h-4 w-4" /> Sala
          </Link>
          {g && (
            <Link to={`/gondolas/${g.id}/planograma`} className={claseBoton.primario}>
              <PencilRuler className="h-4 w-4" /> Editar planograma
            </Link>
          )}
        </>
      }
    >
      {datos && !g ? (
        <Card><Vacio icon={LayoutGrid} titulo="No encontramos esta góndola" /></Card>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <Card className="xl:col-span-7">
              <CardHeader icon={Video} titulo="Cámara de la góndola" bajada="Imagen analizada por el modelo en el nodo de la sucursal"
                accion={
                  <Chip className={senal ? "bg-white text-slate-600 ring-slate-200" : "bg-red-50 text-red-700 ring-red-200"}>
                    <span className={cx("h-1.5 w-1.5 rounded-full", senal ? "bg-marca-500" : "bg-red-500")} /> {senal ? "En línea" : "Sin señal"}
                  </Chip>
                } />
              <div className="p-4">{g && <CamaraGondola gondola={g} />}</div>
            </Card>

            <Card className="xl:col-span-5">
              <CardHeader icon={LayoutGrid} titulo="Estado del planograma"
                bajada={g ? `${niveles.length} niveles · ${g.slots.length} zonas` : ""} />
              <div className="space-y-4 p-4">
                {g && !g.slots.length && <Vacio icon={PencilRuler} titulo="Sin planograma vigente" texto="Define las zonas en el editor para empezar a monitorear." />}
                {niveles.map((n) => (
                  <div key={n}>
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Nivel {n}</p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {g!.slots.filter((s) => s.nivel === n).map((s) => {
                        const e = (s.estado_vivo?.estado_actual || "OK") as EstadoZona;
                        return (
                          <div key={s.id} className={cx("rounded-xl p-3 ring-1 ring-inset", CHIP_ESTADO[e])}>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold opacity-70">N{s.nivel}-P{s.posicion}</span>
                              <EstadoChip estado={e} />
                            </div>
                            <p className="mt-1.5 truncate text-sm font-semibold text-slate-900" title={s.producto_nombre}>{s.producto_nombre}</p>
                            <div className="mt-1.5 flex items-end justify-between gap-2">
                              <div>
                                <p className="text-[10px] font-semibold uppercase tracking-wide opacity-70">Facing (primera línea)</p>
                                <p className="text-lg font-bold leading-none text-slate-900">
                                  {s.estado_vivo?.facing_detectado ?? 0}<span className="text-sm font-medium text-slate-500"> / {s.facing_esperado}</span>
                                </p>
                              </div>
                              <div className="text-right text-[11px] text-slate-500">
                                <p>mínimo {s.minimo_visible}</p>
                                <p title={s.visibilidad === "FRONTAL" ? "La cámara solo ve el frente: un vacío puede ser producto hundido" : "La cámara ve toda la profundidad"}>
                                  {s.visibilidad === "FRONTAL" ? "visión: solo frente" : "visión: completa"}
                                </p>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <Card>
            <CardHeader icon={BellRing} titulo={`Alertas abiertas en esta góndola (${datos?.alertas.length ?? 0})`}
              bajada="Solo lectura: el personal de reposición las atiende desde su celular"
              accion={<Link to="/alertas" className={claseBoton.enlace}>Gestionar en Alertas</Link>} />
            {datos && datos.alertas.length === 0 ? (
              <Vacio icon={CheckCircle2} titulo="Planograma cumplido" texto="No hay quiebres de exhibición ni desórdenes activos en esta góndola." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {(datos?.alertas ?? []).map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                    <CriticidadChip nivel={a.nivel_criticidad} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900">{TEXTO_ACCION[a.tipo as TipoAlerta]} · {a.producto_nombre}</p>
                      <p className="text-xs text-slate-500">
                        Nivel {a.nivel_slot} · Posición {a.posicion_slot} · abierta hace {minutosTexto(a.minutos_abierta)}
                        {a.tomada_por_nombre ? ` · tomada por ${a.tomada_por_nombre}` : ""}
                      </p>
                    </div>
                    {a.estado === "EN_REPOSICION"
                      ? <Chip className="bg-sky-50 text-sky-800 ring-sky-200">En reposición{a.tomada_por_nombre ? ` · ${a.tomada_por_nombre}` : ""}</Chip>
                      : <Chip className="bg-slate-100 text-slate-700 ring-slate-200">Pendiente de tomar</Chip>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </MainTemplate>
  );
};
