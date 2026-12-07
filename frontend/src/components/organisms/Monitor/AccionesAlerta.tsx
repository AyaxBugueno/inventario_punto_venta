// Botones del ciclo de vida de una alerta.
//  - reposicion (reponedor): Tomar → Listo, corregido · Sin stock en bodega · Falso positivo
//    En quiebres de exhibición el cierre distingue "Lo traje al frente" (producto hundido) de "Repuse desde bodega".
//  - supervision (jefatura): solo descartar con motivo
import { useState } from "react";
import { ArrowUpFromLine, CheckCircle2, Hand, PackageX, XCircle } from "lucide-react";
import { gondolaService } from "../../../services/gondola.service";
import { Boton, cx } from "../../ui";

export const MOTIVOS_DESCARTE = [
  "Falso positivo (el producto sí estaba)",
  "Cambio de planograma no publicado",
  "Producto retirado de la venta",
  "Otro motivo",
];

interface Props {
  id: number;
  estado: "PENDIENTE" | "EN_REPOSICION" | string;
  onCambio: () => void;
  grande?: boolean;
  sinStock?: boolean;
  modo?: "reposicion" | "supervision";
  tipo?: string;
  visibilidad?: "COMPLETA" | "FRONTAL";
}

export const AccionesAlerta = ({ id, estado, onCambio, grande = false, sinStock = false, modo = "reposicion", tipo, visibilidad }: Props) => {
  const [ocupado, setOcupado] = useState(false);
  const [descartando, setDescartando] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setOcupado(true);
    try { await fn(); onCambio(); } finally { setOcupado(false); setDescartando(false); }
  };

  if (descartando) {
    return (
      <div className="w-full space-y-2 rounded-lg bg-slate-50 p-3">
        <p className="text-xs font-semibold text-slate-700">¿Por qué no corresponde esta alerta?</p>
        <div className="flex flex-wrap gap-2">
          {MOTIVOS_DESCARTE.map((m) => (
            <button key={m} disabled={ocupado} onClick={() => run(() => gondolaService.descartarAlerta(id, m))}
              className="rounded-full bg-white px-3 py-1.5 text-xs font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-100 cursor-pointer">
              {m}
            </button>
          ))}
          <button onClick={() => setDescartando(false)} className="px-2 text-xs font-semibold text-slate-500 cursor-pointer">Cancelar</button>
        </div>
      </div>
    );
  }

  if (modo === "supervision") {
    return (
      <Boton variante="secundario" disabled={ocupado} onClick={() => setDescartando(true)}
        title="Marcar como falsa alarma: la alerta se cierra y queda registrada como descartada">
        <XCircle className="h-4 w-4" /> No corresponde
      </Boton>
    );
  }

  const g = grande ? "py-3 text-[15px]" : "";
  const falsoPositivo = (
    <Boton className={g} variante="fantasma" disabled={ocupado}
      onClick={() => run(() => gondolaService.descartarAlerta(id, MOTIVOS_DESCARTE[0]))}
      title="El producto sí estaba bien: la cámara se equivocó">
      <XCircle className="h-4 w-4" /> Falso positivo
    </Boton>
  );

  if (sinStock) {
    return (
      <div className={cx("space-y-2", grande && "w-full")}>
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
          Esperando stock de bodega. Cuando llegue el producto, repón y marca la alerta como corregida (o se cerrará sola).
        </p>
        <Boton className={cx(g, grande && "w-full")} disabled={ocupado} onClick={() => run(() => gondolaService.resolverAlerta(id))}>
          <CheckCircle2 className="h-4 w-4" /> Llegó el producto: corregido
        </Boton>
      </div>
    );
  }

  if (estado === "PENDIENTE") {
    return (
      <div className={cx("flex flex-wrap items-center gap-2", grande && "w-full")}>
        <Boton className={cx(g, grande && "flex-1")} disabled={ocupado} onClick={() => run(() => gondolaService.tomarAlerta(id))}>
          <Hand className="h-4 w-4" /> Tomar
        </Boton>
        {falsoPositivo}
      </div>
    );
  }

  const esQuiebre = tipo === "QUIEBRE" || tipo === "QUIEBRE_PARCIAL";
  const frente = (
    <Boton key="f" className={cx(g, grande && "col-span-2")} variante={visibilidad === "FRONTAL" ? "primario" : "secundario"}
      disabled={ocupado} onClick={() => run(() => gondolaService.resolverAlerta(id, "FRENTEADO"))}
      title="Había producto al fondo de la repisa y lo traje al frente">
      <ArrowUpFromLine className="h-4 w-4" /> Lo traje al frente
    </Boton>
  );
  const repuse = (
    <Boton key="r" className={cx(g, grande && "col-span-2")} variante={visibilidad === "FRONTAL" ? "secundario" : "primario"}
      disabled={ocupado} onClick={() => run(() => gondolaService.resolverAlerta(id, "CORREGIDO"))}
      title="No quedaba producto en la repisa: lo traje de bodega">
      <CheckCircle2 className="h-4 w-4" /> Repuse desde bodega
    </Boton>
  );

  return (
    <div className={cx("grid gap-2", grande ? "w-full grid-cols-2" : "grid-flow-col")}>
      {esQuiebre ? (visibilidad === "FRONTAL" ? [frente, repuse] : [repuse, frente]) : (
        <Boton className={cx(g, grande && "col-span-2")} disabled={ocupado} onClick={() => run(() => gondolaService.resolverAlerta(id))}>
          <CheckCircle2 className="h-4 w-4" /> Listo, corregido
        </Boton>
      )}
      <Boton className={g} variante="secundario" disabled={ocupado} onClick={() => run(() => gondolaService.sinStock(id))}
        title="No hay producto en bodega para reponer">
        <PackageX className="h-4 w-4" /> Sin stock en bodega
      </Boton>
      {falsoPositivo}
    </div>
  );
};
