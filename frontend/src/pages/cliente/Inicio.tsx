import { Link } from 'react-router-dom';
import { FiBell, FiCopy, FiCreditCard, FiLayers, FiMapPin, FiPackage, FiPlus } from 'react-icons/fi';
import { ContenidoCuenta, EncabezadoCuenta, TarjetaCifra, useEnviosCliente } from '../../components/CuentaPiezas';
import { Cargando, ErrorCarga, useAviso } from '../../components/ui';
import { api } from '../../lib/api';
import { armarFilasCasillero, textoCasillero, type FilaCasillero } from '../../lib/casillero';
import { useAuth } from '../../lib/auth';
import { resumirCuenta } from '../../lib/cuenta';
import { formatearUsd, primerNombre } from '../../lib/formato';
import type { InfoPublica } from '../../lib/tipos';
import { useCarga } from '../../lib/useCarga';

function FilaDireccion({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  const avisar = useAviso();
  return (
    <div className="flex items-center justify-between gap-3 border-b border-linea py-3 last:border-b-0">
      <p className="min-w-0 text-sm">
        <span className="font-bold text-suave">{etiqueta}: </span>
        <span className="break-words font-bold text-marino-900">{valor}</span>
      </p>
      <button type="button" className="btn btn-suave btn-chico shrink-0" aria-label={`Copiar ${etiqueta}`} onClick={() => void navigator.clipboard?.writeText(valor).then(() => avisar('Copiado.'))}>
        <FiCopy aria-hidden />
      </button>
    </div>
  );
}

function filasSeguras(codigo: string, nombre: string, info: InfoPublica | null): FilaCasillero[] | null {
  if (!info || !codigo || !nombre) return null;
  try {
    return armarFilasCasillero({ codigo, nombre, direccion: info.contacto.direccion, whatsapp: info.contacto.whatsapp });
  } catch (error) {
    console.warn('No se pudo armar la dirección del casillero', { motivo: error instanceof Error ? error.message : 'desconocido' });
    return null;
  }
}

function DireccionCasillero({ codigo, nombre, info }: { codigo: string; nombre: string; info: InfoPublica | null }) {
  const avisar = useAviso();
  const filas = filasSeguras(codigo, nombre, info);
  const copiarTodo = () => {
    if (!filas) return;
    void navigator.clipboard?.writeText(textoCasillero(filas)).then(() => avisar('Dirección completa copiada.'));
  };

  return (
    <section className="tarjeta mt-8 p-5 sm:p-6" aria-labelledby="titulo-direccion">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="titulo-direccion" className="flex items-center gap-2 text-xl"><FiMapPin className="shrink-0 text-oro" aria-hidden /> Tu dirección de casillero</h2>
          <p className="mt-1 text-sm text-suave">Compra en Shein, Temu, AliExpress, Amazon, eBay y más. Copia estos datos en la dirección de entrega de la app y listo: nosotros lo recibimos en Cúcuta y te lo llevamos a Venezuela.</p>
        </div>
        {filas && (
          <button type="button" className="btn btn-acento btn-chico shrink-0" onClick={copiarTodo}>
            <FiCopy aria-hidden /> Copiar todo
          </button>
        )}
      </div>
      <p className="mt-4 rounded-2xl bg-oro-100 px-4 py-3 text-sm text-marino-900">
        <span className="font-bold">Importante:</span> escribe tu número de casillero <span className="codigo font-bold">{codigo}</span> junto a tu nombre, así identificamos tu paquete al llegar.
      </p>
      {filas ? (
        <div className="mt-4 rounded-2xl border border-linea px-4">
          {filas.map((fila) => <FilaDireccion key={fila.etiqueta} etiqueta={fila.etiqueta} valor={fila.valor} />)}
        </div>
      ) : (
        <div className="mt-4"><Cargando lineas={3} /></div>
      )}
    </section>
  );
}

export function Inicio() {
  const { usuario } = useAuth();
  const { datos, cargando, error, recargar } = useEnviosCliente();
  const { datos: info } = useCarga(() => api.get<InfoPublica>('/publico/info'));
  const resumen = datos ? resumirCuenta(datos) : null;

  return (
    <>
      <EncabezadoCuenta
        titulo={`Hola, ${usuario ? primerNombre(usuario.nombre) : ''}`}
        subtitulo={<span className="codigo inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-sm">Casillero {usuario?.codigo}</span>}
        derecha={<Link to="/cuenta/nuevo" className="btn btn-acento"><FiPlus aria-hidden /> Crear alerta</Link>}
      />
      <ContenidoCuenta>
        {cargando && <Cargando lineas={2} />}
        {error && <ErrorCarga mensaje={error} reintentar={() => void recargar()} />}
        {resumen && (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <TarjetaCifra
              titulo="Alertas pendientes"
              valor={String(resumen.alertasPendientes)}
              icono={FiBell}
              detalle="Paquetes que aún no llegan"
              a="/cuenta/mis-envios?pestana=PREALERTAS"
              enlace="Ver alertas"
            />
            <TarjetaCifra
              titulo="En bodega"
              valor={String(resumen.enBodega)}
              icono={FiLayers}
              detalle="Listos para que elijas cuáles enviar"
              a="/cuenta/consolidar"
              enlace="Consolidar envío"
            />
            <TarjetaCifra
              titulo="Por pagar"
              valor={formatearUsd(resumen.saldoPorPagarCentavos)}
              icono={FiCreditCard}
              detalle={<>{resumen.porPagar} {resumen.porPagar === 1 ? 'envío listo' : 'envíos listos'} para pagar</>}
              a="/cuenta/finanzas"
              enlace="Ir a finanzas"
            />
            <TarjetaCifra
              titulo="Pedidos pagados"
              valor={String(resumen.pagados)}
              icono={FiPackage}
              detalle="Historial de tus envíos"
              a="/cuenta/mis-envios?pestana=ACTIVOS"
              enlace="Ver pedidos"
            />
          </div>
        )}

        <DireccionCasillero codigo={usuario?.codigo ?? ''} nombre={usuario?.nombre ?? ''} info={info} />
      </ContenidoCuenta>
    </>
  );
}
