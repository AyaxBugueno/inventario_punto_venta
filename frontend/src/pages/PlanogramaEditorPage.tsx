import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft, Grid3x3, Image as ImageIcon, Magnet, RefreshCw, Redo2, Rocket, Save, Undo2, TriangleAlert,
} from "lucide-react";
import { MainTemplate } from "../components/templates/MainTemplate";
import { useAuthStore } from "../store/useAuthStore";
import {
  ListaZonas, PanelSensibilidad, PlanogramaCanvas, SlotInspector,
  UMBRAL_SOLAPE, aPayload, asignarNiveles, mover, nuevoUid, solapamiento,
  usePlanogramaEditor, zonaNueva,
} from "../components/organisms/PlanogramaEditor";
import {
  mensajeError, planogramaService, type EstadoEditor, type FrameReferencia,
} from "../services/planograma.service";

const ASPECTO_POR_DEFECTO = 9 / 16; // los frames de prueba son verticales

const botonBarra =
  "inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40";

export function PlanogramaEditorPage() {
  const { gondolaId } = useParams();
  const id = Number(gondolaId);
  const navigate = useNavigate();
  const esAdmin = useAuthStore((st) => st.user?.rol) === "ADMIN";
  const ed = usePlanogramaEditor();
  const { zonas, sucio, cargar, deshacer, rehacer } = ed;

  const [estado, setEstado] = useState<EstadoEditor | null>(null);
  const [cargando, setCargando] = useState(true);
  const [seleccionUid, setSeleccionUid] = useState<string | null>(null);
  const [imanes, setImanes] = useState(true);
  const [cuadricula, setCuadricula] = useState(false);
  const [frame, setFrame] = useState<FrameReferencia | null>(null);
  const [refrescoFrame, setRefrescoFrame] = useState(0);
  const [guardando, setGuardando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  // ---- carga: abre (o retoma) el borrador. Entrar a esta página ES la intención de editar.
  useEffect(() => {
    let vivo = true;
    planogramaService
      .abrirBorrador(id)
      .then((e) => {
        if (!vivo) return;
        setEstado(e);
        if (e.borrador) cargar(e.borrador);
      })
      .catch((err) => vivo && setError(mensajeError(err)))
      .finally(() => vivo && setCargando(false));
    return () => {
      vivo = false;
    };
  }, [id, cargar]);

  // ---- imagen de referencia (último frame del worker)
  useEffect(() => {
    let vivo = true;
    let url: string | null = null;
    planogramaService.obtenerFrame(id).then((f) => {
      if (!vivo) {
        if (f) URL.revokeObjectURL(f.url);
        return;
      }
      url = f?.url ?? null;
      setFrame(f);
    });
    return () => {
      vivo = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, refrescoFrame]);

  // ---- avisar antes de cerrar la pestaña con cambios sin guardar
  useEffect(() => {
    if (!sucio) return;
    const aviso = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [sucio]);

  // ---- derivados
  const etiquetas = useMemo(() => {
    const niveles = asignarNiveles(zonas);
    return Object.fromEntries(zonas.map((z, i) => [z.uid, `N${niveles[i].nivel}·P${niveles[i].posicion}`]));
  }, [zonas]);

  const conSolape = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < zonas.length; i++)
      for (let j = i + 1; j < zonas.length; j++)
        if (solapamiento(zonas[i], zonas[j]) > UMBRAL_SOLAPE) {
          set.add(zonas[i].uid);
          set.add(zonas[j].uid);
        }
    return set;
  }, [zonas]);

  const usados = useMemo(
    () => new Set(zonas.flatMap((z) => (z.productoId === null ? [] : [z.productoId]))),
    [zonas],
  );
  const sinProducto = zonas.filter((z) => z.productoId === null).length;
  const seleccionada = zonas.find((z) => z.uid === seleccionUid) ?? null;
  const vigente = estado?.vigente ?? null;
  const borrador = estado?.borrador ?? null;

  // ---- acciones
  const guardar = useCallback(async (): Promise<boolean> => {
    if (sinProducto > 0) {
      setError(`Asigna un producto a ${sinProducto === 1 ? "la zona marcada en rojo" : `las ${sinProducto} zonas marcadas en rojo`} antes de guardar.`);
      return false;
    }
    setGuardando(true);
    setError(null);
    try {
      await planogramaService.guardarBorrador(id, {
        umbral_apertura_snapshots: ed.umbrales.apertura,
        umbral_cierre_snapshots: ed.umbrales.cierre,
        slots: aPayload(zonas),
      });
      ed.marcarGuardado();
      setAviso("Borrador guardado");
      return true;
    } catch (err) {
      setError(mensajeError(err));
      return false;
    } finally {
      setGuardando(false);
    }
  }, [id, ed, zonas, sinProducto]);

  const publicar = async () => {
    setConfirmando(false);
    if (sucio && !(await guardar())) return;
    setGuardando(true);
    try {
      await planogramaService.publicar(id);
      navigate(`/gondolas/${id}`);
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setGuardando(false);
    }
  };

  const descartar = async () => {
    if (!window.confirm("¿Descartar todos los cambios del borrador? El planograma vigente no se modifica.")) return;
    try {
      await planogramaService.descartarBorrador(id);
      navigate(`/gondolas/${id}`);
    } catch (err) {
      setError(mensajeError(err));
    }
  };

  const volver = () => {
    if (sucio && !window.confirm("Hay cambios sin guardar. ¿Salir de todos modos?")) return;
    navigate(`/gondolas/${id}`);
  };

  const duplicar = useCallback(() => {
    const z = zonas.find((q) => q.uid === seleccionUid);
    if (!z) return;
    const r = mover(z, 0.02, 0.02);
    const copia = { ...z, ...r, uid: nuevoUid() };
    ed.agregarZona(copia);
    setSeleccionUid(copia.uid);
  }, [zonas, seleccionUid, ed]);

  const eliminar = useCallback(() => {
    if (!seleccionUid) return;
    ed.eliminarZona(seleccionUid);
    setSeleccionUid(null);
  }, [seleccionUid, ed]);

  // ---- atajos de teclado
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const tecla = e.key.toLowerCase();
      if (mod && tecla === "s") {
        e.preventDefault();
        void guardar();
        return;
      }
      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
      if (mod && tecla === "z") {
        e.preventDefault();
        if (e.shiftKey) rehacer(); else deshacer();
      } else if (mod && tecla === "y") {
        e.preventDefault();
        rehacer();
      } else if (!seleccionUid) {
        return;
      } else if (mod && tecla === "d") {
        e.preventDefault();
        duplicar();
      } else if (tecla === "delete" || tecla === "backspace") {
        e.preventDefault();
        eliminar();
      } else if (tecla === "escape") {
        setSeleccionUid(null);
      } else if (tecla.startsWith("arrow")) {
        e.preventDefault();
        const z = zonas.find((q) => q.uid === seleccionUid);
        if (!z) return;
        const paso = e.shiftKey ? 0.01 : 0.002;
        const dx = tecla === "arrowleft" ? -paso : tecla === "arrowright" ? paso : 0;
        const dy = tecla === "arrowup" ? -paso : tecla === "arrowdown" ? paso : 0;
        ed.actualizarZona(z.uid, mover(z, dx, dy), "flechas");
      }
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [guardar, deshacer, rehacer, seleccionUid, zonas, duplicar, eliminar, ed]);

  // ---- render
  if (cargando) {
    return <MainTemplate><p className="py-20 text-center text-slate-500">Abriendo el editor…</p></MainTemplate>;
  }
  if (!estado) {
    return (
      <MainTemplate>
        <div className="mx-auto max-w-md rounded-xl border border-red-200 bg-red-50 p-6 text-center">
          <p className="mb-4 text-sm text-red-700">{error ?? "No se pudo abrir el editor."}</p>
          <button className={botonBarra} onClick={() => navigate(`/gondolas/${id}`)}>Volver a la góndola</button>
        </div>
      </MainTemplate>
    );
  }

  return (
    <MainTemplate>
      {/* Barra superior */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button className={botonBarra} onClick={volver}><ArrowLeft className="h-4 w-4" /> Góndola</button>
          <div>
            <h1 className="text-lg font-bold text-slate-800">
              Modificar planograma · {estado.gondola.codigo}
            </h1>
            <p className="text-xs text-slate-500">
              {estado.gondola.nombre}
              {borrador && ` · borrador v${borrador.version}`}
              {vigente ? ` sobre v${vigente.version} vigente` : " · esta góndola aún no tiene planograma"}
            </p>
          </div>
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${sucio ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>
            {sucio ? "Cambios sin guardar" : "Guardado"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button className={botonBarra} onClick={descartar}>Descartar borrador</button>
          <button className={botonBarra} disabled={guardando || !sucio} onClick={() => void guardar()} title="Ctrl+S">
            <Save className="h-4 w-4" /> Guardar borrador
          </button>
          <button
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40"
            disabled={guardando || zonas.length === 0 || sinProducto > 0}
            onClick={() => setConfirmando(true)}
          >
            <Rocket className="h-4 w-4" /> Publicar
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-3 flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-red-400 hover:text-red-700">✕</button>
        </div>
      )}
      {aviso && !error && !sucio && (
        <div className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-700">{aviso}</div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_360px]">
        {/* Lienzo */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button className={botonBarra} onClick={deshacer} disabled={!ed.puedeDeshacer} title="Deshacer (Ctrl+Z)"><Undo2 className="h-4 w-4" /></button>
            <button className={botonBarra} onClick={rehacer} disabled={!ed.puedeRehacer} title="Rehacer (Ctrl+Shift+Z)"><Redo2 className="h-4 w-4" /></button>
            <span className="mx-1 h-5 w-px bg-slate-200" />
            <button className={`${botonBarra} ${imanes ? "!border-blue-400 !bg-blue-50 !text-blue-700" : ""}`} onClick={() => setImanes(!imanes)} title="Pega los bordes a los de otras zonas (mantén Alt para desactivarlo al arrastrar)">
              <Magnet className="h-4 w-4" /> Imán
            </button>
            <button className={`${botonBarra} ${cuadricula ? "!border-blue-400 !bg-blue-50 !text-blue-700" : ""}`} onClick={() => setCuadricula(!cuadricula)}>
              <Grid3x3 className="h-4 w-4" /> Cuadrícula
            </button>
            <button className={botonBarra} onClick={() => setRefrescoFrame((n) => n + 1)} title="Carga la última imagen que envió la cámara">
              <RefreshCw className="h-4 w-4" /> Actualizar imagen
            </button>
            {!frame && <span className="inline-flex items-center gap-1 text-xs text-slate-500"><ImageIcon className="h-3.5 w-3.5" /> sin imagen</span>}
          </div>

          <PlanogramaCanvas
            zonas={zonas}
            seleccionUid={seleccionUid}
            etiquetas={etiquetas}
            conSolape={conSolape}
            imagenUrl={frame?.url ?? null}
            aspecto={frame ? frame.ancho / frame.alto : ASPECTO_POR_DEFECTO}
            imanes={imanes}
            cuadricula={cuadricula}
            onSeleccionar={setSeleccionUid}
            onGestoInicio={ed.iniciarGesto}
            onCambiar={(uid, rect) => ed.actualizarZona(uid, rect)}
            onDibujar={(rect) => {
              const z = zonaNueva(rect);
              ed.agregarZona(z);
              setSeleccionUid(z.uid);
            }}
          />

          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            <b>Arrastra</b> sobre la imagen para dibujar una zona · <b>arrastra una zona</b> para moverla · tira de los
            <b> cuadritos</b> para cambiar su tamaño · flechas para ajustar fino (Shift = más rápido) · Supr para borrar.
          </p>
        </div>

        {/* Panel lateral */}
        <aside className="space-y-4">
          {(sinProducto > 0 || conSolape.size > 0) && (
            <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              {sinProducto > 0 && (
                <p className="flex gap-1.5"><TriangleAlert className="h-4 w-4 shrink-0" /> {sinProducto} zona(s) sin producto: no se puede guardar así.</p>
              )}
              {conSolape.size > 0 && (
                <p className="flex gap-1.5"><TriangleAlert className="h-4 w-4 shrink-0" /> Hay zonas que se pisan (borde naranja). Cada detección se asigna a una sola zona, así que conviene separarlas.</p>
              )}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            {seleccionada ? (
              <SlotInspector
                zona={seleccionada}
                etiqueta={etiquetas[seleccionada.uid]}
                usados={usados}
                onCambiar={(parche, clave) =>
                  clave ? ed.actualizarZona(seleccionada.uid, parche, clave) : ed.editarZona(seleccionada.uid, parche)
                }
                onEliminar={eliminar}
                onDuplicar={duplicar}
              />
            ) : (
              <p className="text-sm text-slate-500">Selecciona una zona en la imagen o en la lista para editar su producto, tamaño y posición.</p>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="mb-2 text-sm font-bold text-slate-800">Zonas ({zonas.length})</h3>
            <ListaZonas zonas={zonas} etiquetas={etiquetas} seleccionUid={seleccionUid} conSolape={conSolape} onSeleccionar={setSeleccionUid} />
          </div>

          <PanelSensibilidad umbrales={ed.umbrales} onCambiar={ed.cambiarUmbrales} bloqueado={!esAdmin} />
        </aside>
      </div>

      {/* Confirmación de publicación */}
      {confirmando && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h2 className="mb-2 text-lg font-bold text-slate-800">Publicar planograma</h2>
            <p className="mb-3 text-sm text-slate-600">
              {vigente
                ? `La versión ${borrador?.version} reemplazará a la v${vigente.version} (${vigente.slots.length} → ${zonas.length} zonas).`
                : `Se publicará la primera versión con ${zonas.length} zonas.`}
            </p>
            <ul className="mb-5 list-disc space-y-1 pl-5 text-sm text-slate-600">
              <li>El motor de alertas usará el nuevo diseño desde la próxima lectura.</li>
              <li>Las alertas abiertas de esta góndola se cerrarán (la pérdida ya registrada se conserva).</li>
              <li>La versión anterior queda archivada en el historial.</li>
            </ul>
            <div className="flex justify-end gap-2">
              <button className={botonBarra} onClick={() => setConfirmando(false)}>Cancelar</button>
              <button className="rounded-md bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-700" onClick={() => void publicar()}>
                Publicar ahora
              </button>
            </div>
          </div>
        </div>
      )}
    </MainTemplate>
  );
}
