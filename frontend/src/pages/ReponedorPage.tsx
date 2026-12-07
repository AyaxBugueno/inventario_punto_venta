// Vista móvil del personal de reposición: mis alertas → detalle → tomar / resolver
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Clock, LayoutDashboard, LogOut, MapPin, Megaphone, PackageX, RefreshCw, Tag } from "lucide-react";
import { Logo, cerrarSesion } from "../components/templates/MainTemplate";
import {
  Boton, CriticidadChip, EstadoChip, Vacio, cx, minutosTexto, TEXTO_ACCION,
  type EstadoZona, type TipoAlerta,
} from "../components/ui";
import { AccionesAlerta } from "../components/organisms/Monitor/AccionesAlerta";
import { usePolling } from "../hooks/polling/usePolling";
import { equipoService } from "../services/equipo.service";
import { planoService, type AlertaPriorizada } from "../services/plano.service";
import { gondolaService, type GondolaMonitor, type SlotEstadoVivo } from "../services/gondola.service";
import { mensajeError } from "../services/planograma.service";
import { CapturaZona } from "../components/organisms/Monitor/CapturaZona";
import { BotonTema } from "../components/ui/BotonTema";
import { useAuthStore } from "../store/useAuthStore";
import { ROLES_GESTION } from "../domain/models/Usuario";

type Filtro = "todas" | "mias" | "stock";

const BORDE: Record<string, string> = {
  CRITICA: "border-red-300", ALTA: "border-orange-300", MEDIA: "border-amber-200", BAJA: "border-slate-200",
};

export const ReponedorPage = () => {
  const user = useAuthStore((s) => s.user);
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [abierta, setAbierta] = useState<number | null>(null);
  const { datos, actualizado, refrescar } = usePolling(() => planoService.getAlertas(), 3000);
  const { datos: gondolas } = usePolling(() => gondolaService.getGondolas(), 10000);
  const { datos: mia } = usePolling(() => equipoService.yo(), 60000);
  const asignacion = !mia || mia.todas ? null
    : mia.tipo === "EXTERNO" ? `Tus marcas: ${mia.marcas.map((m) => m.nombre).join(", ")}`
    : `Tu zona: ${mia.gondolas.map((g) => g.codigo).join(", ")}`;

  const [reportando, setReportando] = useState(false);
  const activas = useMemo(() => (datos ?? []).filter((a) => !a.sin_stock_en), [datos]);
  const enEspera = useMemo(() => (datos ?? []).filter((a) => a.sin_stock_en), [datos]);
  const mias = useMemo(() => activas.filter((a) => a.tomada_por === user?.id), [activas, user?.id]);
  const lista = filtro === "mias" ? mias : filtro === "stock" ? enEspera : activas;
  const detalle = (datos ?? []).find((a) => a.id === abierta) ?? null;
  const esGestion = !!user?.rol && ROLES_GESTION.includes(user.rol);

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950">
      <header className="sticky top-0 z-20 bg-slate-900 px-4 pb-4 pt-3 text-white shadow dark:border-b dark:border-slate-800">
        <div className="mx-auto flex max-w-md items-center justify-between">
          <Logo claro />
          <div className="flex items-center gap-1">
            {esGestion && (
              <Link to="/inicio" title="Ir a gestión" className="rounded-md p-2 text-slate-300 hover:bg-slate-800"><LayoutDashboard className="h-5 w-5" /></Link>
            )}
            <BotonTema className="p-2 text-slate-300 hover:bg-slate-800" />
            <button onClick={cerrarSesion} title="Cerrar sesión" className="rounded-md p-2 text-slate-300 hover:bg-slate-800 cursor-pointer"><LogOut className="h-5 w-5" /></button>
          </div>
        </div>
        {!detalle && (
          <div className="mx-auto mt-4 max-w-md">
            <p className="text-lg font-bold">Hola, {user?.first_name || user?.username}</p>
            <p className="text-xs text-slate-400">
              {datos ? `${activas.length} ${activas.length === 1 ? "alerta" : "alertas"} por atender` : "Cargando…"} · {mias.length} {mias.length === 1 ? "tomada" : "tomadas"} por ti
            </p>
            {asignacion && (
              <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-slate-200">
                {mia?.tipo === "EXTERNO" ? <Tag className="h-3 w-3" /> : <MapPin className="h-3 w-3" />} {asignacion}
              </p>
            )}
          </div>
        )}
      </header>

      <main className="mx-auto max-w-md px-4 py-4">
        {reportando ? (
          <ReportarNoDetectado gondolas={gondolas ?? []} onVolver={() => setReportando(false)}
            onListo={() => { setReportando(false); refrescar(); }} />
        ) : detalle ? (
          <Detalle alerta={detalle}
            slot={gondolas?.find((g) => g.id === detalle.gondola)?.slots.find((z) => z.nivel === detalle.nivel_slot && z.posicion === detalle.posicion_slot)}
            onVolver={() => setAbierta(null)} onCambio={() => { refrescar(); setAbierta(null); }} />
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-slate-800">
              {([
                ["todas", "Por atender", activas.length],
                ["mias", "Tomadas por mí", mias.length],
                ["stock", "Esperando stock", enEspera.length],
              ] as const).map(([v, t, n]) => (
                <button key={v} onClick={() => setFiltro(v as Filtro)}
                  className={cx("rounded-md px-1 py-1.5 text-center text-xs font-semibold leading-tight transition cursor-pointer",
                    filtro === v ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white" : "text-slate-500")}>
                  {t} <span className="opacity-70">({n})</span>
                </button>
              ))}
            </div>
            <button onClick={refrescar} className="flex items-center gap-1 text-[11px] text-slate-500 cursor-pointer">
              <RefreshCw className="h-3 w-3" /> Actualizado {actualizado?.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
            </button>

            {datos && lista.length === 0 && (
              <div className="rounded-2xl bg-white">
                <Vacio icon={CheckCircle2}
                  titulo={filtro === "mias" ? "No tienes tareas tomadas" : filtro === "stock" ? "Nada esperando stock" : "Todo en orden"}
                  texto={filtro === "mias" ? "Toma una alerta de la lista para empezar." : filtro === "stock" ? "No hay alertas detenidas por falta de producto en bodega." : "No hay góndolas que necesiten reposición ahora."} />
              </div>
            )}

            {filtro === "stock" && enEspera.length > 0 && (
              <p className="px-1 text-xs text-slate-500">Alertas que no se pudieron reponer por falta de producto en bodega. La jefatura las ve para avisar a compras.</p>
            )}
            {lista.map((a) => (
              <button key={a.id} onClick={() => setAbierta(a.id)}
                className={cx("w-full rounded-2xl border-2 bg-white p-4 text-left shadow-sm active:scale-[0.99] cursor-pointer", BORDE[a.nivel_criticidad])}>
                <div className="flex items-center justify-between gap-2">
                  <CriticidadChip nivel={a.nivel_criticidad} />
                  <span className="flex items-center gap-1 text-xs text-slate-500"><Clock className="h-3.5 w-3.5" />{minutosTexto(a.minutos_abierta)}</span>
                </div>
                <p className="mt-2 text-lg font-bold leading-tight text-slate-900">{TEXTO_ACCION[a.tipo as TipoAlerta]}</p>
                <p className="text-sm text-slate-700">{a.producto_nombre}{a.marca && mia?.tipo === "EXTERNO" ? <span className="text-slate-400"> · {a.marca}</span> : null}</p>
                <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-slate-700">
                  <MapPin className="h-4 w-4" /> {a.gondola_codigo} · Nivel {a.nivel_slot} · Posición {a.posicion_slot}
                </p>
                {a.sin_stock_en ? (
                  <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-900">
                    <PackageX className="h-3.5 w-3.5" /> Sin stock en bodega · esperando pedido
                  </p>
                ) : a.estado === "EN_REPOSICION" && (
                  <p className="mt-2 rounded-lg bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-800">
                    {a.tomada_por === user?.id ? "La tomaste tú" : `En reposición${a.tomada_por_nombre ? ` · ${a.tomada_por_nombre}` : ""}`}
                  </p>
                )}
              </button>
            ))}

            <button onClick={() => setReportando(true)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-white/60 px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-white cursor-pointer">
              <Megaphone className="h-4 w-4" /> Reportar un problema que el sistema no detectó
            </button>
          </div>
        )}
      </main>
    </div>
  );
};

const instruccion = (a: AlertaPriorizada, z?: SlotEstadoVivo) => {
  const esp = z?.facing_esperado, vis = z?.estado_vivo?.facing_detectado ?? 0;
  // En niveles donde la cámara solo ve el frente, un frente vacío puede ser producto hundido
  const frontal = a.visibilidad === "FRONTAL";
  const meta = esp ? ` hasta dejar ${esp} frente${esp > 1 ? "s" : ""} visible${esp > 1 ? "s" : ""}` : "";
  switch (a.tipo) {
    case "QUIEBRE":
      return frontal
        ? `Quiebre de exhibición: no se ve ${a.producto_nombre} en el frente. Revisa el fondo de la repisa: si queda producto, tráelo al frente${meta}; si no queda, repón desde bodega.`
        : `Quiebre de exhibición: no queda producto visible. Repón ${a.producto_nombre}${meta}.`;
    case "QUIEBRE_PARCIAL":
      return frontal
        ? `Facing insuficiente: se ven ${vis}${esp ? ` de ${esp}` : ""} frentes. Trae al frente el producto que esté atrás; si no alcanza, completa con ${a.producto_nombre} de bodega.`
        : `Facing insuficiente: se ven ${vis}${esp ? ` de ${esp}` : ""} frentes. Completa la primera línea con ${a.producto_nombre}.`;
    case "DESORDEN":
      return `El producto está, pero desordenado. Carea ${a.producto_nombre}: frentes hacia el cliente y alineados al borde.`;
    case "MAL_UBICADO":
      return `En esta zona va ${a.producto_nombre}. Retira el producto que no corresponde y déjalo en su lugar.`;
    default:
      return "";
  }
};

const Detalle = ({ alerta: a, slot, onVolver, onCambio }: {
  alerta: AlertaPriorizada; slot?: SlotEstadoVivo; onVolver: () => void; onCambio: () => void;
}) => (
  <div className="space-y-4">
    <button onClick={onVolver} className="flex items-center gap-1 text-sm font-semibold text-slate-600 cursor-pointer">
      <ArrowLeft className="h-4 w-4" /> Volver a la lista
    </button>
    <div className="space-y-4 rounded-2xl bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <CriticidadChip nivel={a.nivel_criticidad} />
        <span className="flex items-center gap-1 text-xs text-slate-500"><Clock className="h-3.5 w-3.5" />hace {minutosTexto(a.minutos_abierta)}</span>
      </div>
      <div>
        <p className="text-2xl font-bold leading-tight text-slate-900">{TEXTO_ACCION[a.tipo as TipoAlerta]}</p>
        <p className="text-base text-slate-700">{a.producto_nombre}</p>
      </div>

      <CapturaZona alertaId={a.id} gondolaId={a.gondola} evidenciaEn={a.evidencia_en} slot={slot} tipo={a.tipo} />

      <div className="grid grid-cols-3 gap-2 text-center">
        {[["Góndola", a.gondola_codigo], ["Nivel", a.nivel_slot], ["Posición", a.posicion_slot]].map(([k, v]) => (
          <div key={String(k)} className="rounded-xl bg-slate-100 py-2.5">
            <p className="text-[11px] font-medium uppercase text-slate-500">{k}</p>
            <p className="text-xl font-bold text-slate-900">{v}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-inset ring-slate-200">
        <div className="mb-1 flex items-center gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Qué corregir</p>
          <EstadoChip estado={a.tipo as EstadoZona} />
        </div>
        <p className="text-sm text-slate-800">{instruccion(a, slot)}</p>
        {slot && (
          <p className="mt-1 text-xs text-slate-500">
            Frentes visibles ahora: {slot.estado_vivo?.facing_detectado ?? 0} de {slot.facing_esperado} · mínimo {slot.minimo_visible}
          </p>
        )}
      </div>
      <p className="text-xs text-slate-500">{a.gondola_nombre}{a.estado === "EN_REPOSICION" && a.tomada_por_nombre ? ` · tomada por ${a.tomada_por_nombre}` : ""}</p>
    </div>
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <AccionesAlerta id={a.id} estado={a.estado} onCambio={onCambio} grande sinStock={!!a.sin_stock_en}
        tipo={a.tipo} visibilidad={a.visibilidad} />
      <p className="mt-3 text-[11px] text-slate-500">
        Si la cámara ve la góndola correcta durante dos lecturas seguidas, la alerta se cierra sola.
      </p>
    </div>
  </div>
);


// Falso negativo: el reponedor encontró en la góndola algo que el sistema no alertó
const TIPOS_REPORTE: { valor: TipoAlerta; texto: string }[] = [
  { valor: "QUIEBRE", texto: "Quiebre de exhibición" },
  { valor: "QUIEBRE_PARCIAL", texto: "Facing insuficiente" },
  { valor: "DESORDEN", texto: "Desorden" },
  { valor: "MAL_UBICADO", texto: "Producto fuera de planograma" },
];

const ReportarNoDetectado = ({ gondolas, onVolver, onListo }: {
  gondolas: GondolaMonitor[]; onVolver: () => void; onListo: () => void;
}) => {
  const [gid, setGid] = useState<number | "">("");
  const [zona, setZona] = useState("");
  const [tipo, setTipo] = useState<TipoAlerta | "">("");
  const [corregido, setCorregido] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const g = gondolas.find((x) => x.id === gid);
  const listo = gid !== "" && zona && tipo;

  const enviar = async () => {
    if (!listo || !g) return;
    const [nivel, posicion] = zona.split("-").map(Number);
    setEnviando(true); setError(null);
    try {
      await gondolaService.reportarNoDetectado({ gondola: g.id, nivel, posicion, tipo: tipo as string, corregido });
      onListo();
    } catch (e) {
      setError(mensajeError(e));
    } finally {
      setEnviando(false);
    }
  };

  const campo = "w-full rounded-xl border-0 bg-slate-50 px-3 py-3 text-base text-slate-900 ring-1 ring-inset ring-slate-200";
  return (
    <div className="space-y-4">
      <button onClick={onVolver} className="flex items-center gap-1 text-sm font-semibold text-slate-600 cursor-pointer">
        <ArrowLeft className="h-4 w-4" /> Volver a la lista
      </button>
      <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
        <div>
          <p className="text-xl font-bold text-slate-900">Reportar problema no detectado</p>
          <p className="mt-1 text-sm text-slate-500">Si encontraste algo que el sistema no alertó, regístralo aquí. Sirve para medir y mejorar el modelo.</p>
        </div>
        <label className="block space-y-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Góndola</span>
          <select className={campo} value={gid} onChange={(e) => { setGid(e.target.value ? Number(e.target.value) : ""); setZona(""); }}>
            <option value="">Elige la góndola…</option>
            {gondolas.map((x) => <option key={x.id} value={x.id}>{x.codigo} · {x.nombre.replace("Góndola ", "")}</option>)}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Zona</span>
          <select className={campo} value={zona} onChange={(e) => setZona(e.target.value)} disabled={!g}>
            <option value="">Elige nivel y posición…</option>
            {(g?.slots ?? []).map((z) => (
              <option key={z.id} value={`${z.nivel}-${z.posicion}`}>Nivel {z.nivel} · Posición {z.posicion} · {z.producto_nombre}</option>
            ))}
          </select>
        </label>
        <div className="space-y-1">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Qué encontraste</span>
          <div className="grid grid-cols-2 gap-2">
            {TIPOS_REPORTE.map((t) => (
              <button key={t.valor} onClick={() => setTipo(t.valor)}
                className={cx("rounded-xl px-3 py-3 text-left text-sm font-semibold ring-1 ring-inset cursor-pointer",
                  tipo === t.valor ? "bg-slate-900 text-white ring-slate-900 dark:bg-slate-100 dark:text-slate-900" : "bg-white text-slate-700 ring-slate-200")}>
                {t.texto}
              </button>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-3 ring-1 ring-inset ring-slate-200">
          <input type="checkbox" checked={corregido} onChange={(e) => setCorregido(e.target.checked)} className="h-5 w-5" />
          <span className="text-sm text-slate-700">Ya lo corregí</span>
        </label>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      </div>
      <Boton className="w-full py-3 text-base" disabled={!listo || enviando} onClick={enviar}>
        <Megaphone className="h-4 w-4" /> {enviando ? "Enviando…" : "Registrar reporte"}
      </Boton>
    </div>
  );
};
