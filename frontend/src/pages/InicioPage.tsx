// Inicio de Jefatura / Administración: estado de la sala de un vistazo
import { Link } from "react-router-dom";
import {
  BellRing, CheckCircle2, ChevronRight, Clock, PackageSearch, PackageX, Radio, ScanEye,
} from "lucide-react";
import { MainTemplate } from "../components/templates/MainTemplate";
import {
  Card, CardHeader, CriticidadChip, EstadoChip, Kpi, Vacio, cx, minutosTexto, ubicacionTexto,
  TEXTO_ACCION, PUNTO_ESTADO, claseBoton, type EstadoZona, type TipoAlerta,
} from "../components/ui";
import { usePolling, peorEstado } from "../hooks/polling/usePolling";
import { gondolaService } from "../services/gondola.service";
import { planoService } from "../services/plano.service";
import { indicadoresService } from "../services/indicadores.service";
import { useAuthStore } from "../store/useAuthStore";

const SEG_SIN_SENAL = 10;

export const InicioPage = () => {
  const user = useAuthStore((s) => s.user);
  const { datos, actualizado } = usePolling(async () => {
    const [ind, alertas, gondolas] = await Promise.all([
      indicadoresService.get(1),
      planoService.getAlertas(),
      gondolaService.getGondolas(),
    ]);
    return { ind, alertas, gondolas };
  }, 4000);

  const ea = datos?.ind.estado_actual;
  const per = datos?.ind.periodo;
  const abiertas = (ea?.alertas_pendientes ?? 0) + (ea?.alertas_en_reposicion ?? 0);

  return (
    <MainTemplate
      title={`Hola, ${user?.first_name || user?.username || ""}`}
      subtitle={`Estado de la sala en tiempo casi real${actualizado ? ` · actualizado ${actualizado.toLocaleTimeString("es-CL")}` : ""}`}
      actions={
        <Link to="/alertas" className={claseBoton.primario}>
          <BellRing className="h-4 w-4" /> Ver alertas
        </Link>
      }
    >
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi etiqueta="Disponibilidad en góndola (OSA)" icon={PackageSearch}
            valor={ea?.osa_pct != null ? `${ea.osa_pct}%` : "—"}
            detalle={ea ? `${ea.zonas_monitoreadas} zonas · planograma cumplido en ${ea.cumplimiento_planograma_pct ?? "—"}%` : "Cargando…"} />
          <Kpi etiqueta="Alertas abiertas" icon={BellRing} tono={abiertas ? "rojo" : "slate"}
            valor={abiertas}
            detalle={ea ? `${ea.alertas_pendientes} pendientes · ${ea.alertas_en_reposicion} en reposición` : ""} />
          <Kpi etiqueta="Tiempo medio de resolución (hoy)" icon={Clock} tono="ambar"
            valor={minutosTexto(per?.mttr_minutos)}
            detalle={per ? `${per.alertas_resueltas} alertas resueltas hoy` : ""} />
          <Kpi etiqueta="Esperando stock en bodega" icon={PackageX} tono="slate"
            valor={ea?.esperando_stock ?? "—"}
            detalle="El reponedor no encontró producto en bodega · avisar a compras" />
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <Card className="xl:col-span-8">
            <CardHeader icon={BellRing} titulo="Alertas priorizadas"
              bajada="Las más críticas primero: tipo de problema, tiempo abierta y frentes faltantes"
              accion={<Link to="/alertas" className={claseBoton.enlace}>Ver todas</Link>} />
            {datos && datos.alertas.length === 0 ? (
              <Vacio icon={CheckCircle2} titulo="Sin alertas abiertas" texto="Todas las góndolas monitoreadas cumplen su planograma." />
            ) : (
              <ul className="divide-y divide-slate-100">
                {(datos?.alertas ?? []).slice(0, 6).map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                    <CriticidadChip nivel={a.nivel_criticidad} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {TEXTO_ACCION[a.tipo as TipoAlerta]} · {a.producto_nombre}
                      </p>
                      <p className="text-xs text-slate-500">{ubicacionTexto(a.gondola_codigo, a.nivel_slot, a.posicion_slot)}</p>
                    </div>
                    <EstadoChip estado={a.tipo as EstadoZona} />
                    <div className="w-28 text-right">
                      <p className="text-xs font-semibold text-slate-700">{minutosTexto(a.minutos_abierta)}</p>
                      <p className="text-[11px] text-slate-500">{a.estado === "EN_REPOSICION" ? `En reposición${a.tomada_por_nombre ? ` · ${a.tomada_por_nombre}` : ""}` : "Pendiente"}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="xl:col-span-4">
            <CardHeader icon={ScanEye} titulo="Góndolas"
              bajada={ea ? `${ea.gondolas_activas - ea.gondolas_sin_senal} de ${ea.gondolas_activas} con señal` : ""}
              accion={<Link to="/sala" className={claseBoton.enlace}>Ver en la sala</Link>} />
            <ul className="divide-y divide-slate-100">
              {[...(datos?.gondolas ?? [])]
                .sort((a, b) => b.alertas_activas_count - a.alertas_activas_count || a.codigo.localeCompare(b.codigo))
                .slice(0, 8)
                .map((g) => {
                const estado = peorEstado(g.slots.map((s) => s.estado_vivo?.estado_actual || "OK")) as EstadoZona;
                const senal = !!g.ultimo_latido && (Date.now() - new Date(g.ultimo_latido).getTime()) / 1000 < SEG_SIN_SENAL;
                return (
                  <li key={g.id}>
                    <Link to={`/gondolas/${g.id}`} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50">
                      <span className={cx("h-2.5 w-2.5 shrink-0 rounded-full", g.slots.length ? PUNTO_ESTADO[estado] : "bg-slate-300")} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-900">{g.codigo} · {g.nombre}</p>
                        <p className="text-[11px] text-slate-500">
                          {g.slots.length ? `${g.slots.length} zonas` : "Sin planograma"} · {g.alertas_activas_count} alertas
                        </p>
                      </div>
                      <Radio className={cx("h-3.5 w-3.5", senal ? "text-marca-500" : "text-slate-300")} />
                      <ChevronRight className="h-4 w-4 text-slate-300" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      </div>
    </MainTemplate>
  );
};
