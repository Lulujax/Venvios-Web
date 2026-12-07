export type AtajoPeriodo = 'hoy' | 'ayer' | 'semana' | 'mes' | 'mes-pasado' | 'ultimos-30';

export interface RangoFechas {
  desde: string;
  hasta: string;
}

export const ATAJOS_PERIODO: Array<{ valor: AtajoPeriodo; etiqueta: string }> = [
  { valor: 'hoy', etiqueta: 'Hoy' },
  { valor: 'ayer', etiqueta: 'Ayer' },
  { valor: 'semana', etiqueta: 'Esta semana' },
  { valor: 'mes', etiqueta: 'Este mes' },
  { valor: 'mes-pasado', etiqueta: 'Mes pasado' },
  { valor: 'ultimos-30', etiqueta: 'Últimos 30 días' },
];

const DIAS_ATRAS: Partial<Record<AtajoPeriodo, number>> = { 'ultimos-30': 30 };

export function fechaLocal(fecha: Date): string {
  if (!(fecha instanceof Date) || Number.isNaN(fecha.getTime())) throw new Error('La fecha para el periodo no es válida.');
  const anio = String(fecha.getFullYear()).padStart(4, '0');
  const mes = String(fecha.getMonth() + 1).padStart(2, '0');
  const dia = String(fecha.getDate()).padStart(2, '0');
  return `${anio}-${mes}-${dia}`;
}

function diaDelMismoMes(base: Date, desplazamientoDias: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + desplazamientoDias);
}

export function rangoDeAtajo(atajo: AtajoPeriodo, ahora: Date = new Date()): RangoFechas {
  const hoy = fechaLocal(ahora);
  let rango: RangoFechas;
  if (atajo === 'hoy') rango = { desde: hoy, hasta: hoy };
  else if (atajo === 'ayer') {
    const ayer = fechaLocal(diaDelMismoMes(ahora, -1));
    rango = { desde: ayer, hasta: ayer };
  } else if (atajo === 'semana') {
    const diasDesdeLunes = (ahora.getDay() + 6) % 7;
    rango = { desde: fechaLocal(diaDelMismoMes(ahora, -diasDesdeLunes)), hasta: hoy };
  } else if (atajo === 'mes') {
    rango = { desde: fechaLocal(new Date(ahora.getFullYear(), ahora.getMonth(), 1)), hasta: hoy };
  } else if (atajo === 'mes-pasado') {
    rango = {
      desde: fechaLocal(new Date(ahora.getFullYear(), ahora.getMonth() - 1, 1)),
      hasta: fechaLocal(new Date(ahora.getFullYear(), ahora.getMonth(), 0)),
    };
  } else {
    const dias = DIAS_ATRAS[atajo];
    if (dias === undefined) throw new Error(`Atajo de periodo desconocido: ${String(atajo)}`);
    rango = { desde: fechaLocal(diaDelMismoMes(ahora, -dias)), hasta: hoy };
  }
  if (rango.desde > rango.hasta) throw new Error('El atajo produjo un periodo invertido.');
  return rango;
}

export function atajoDeRango(desde: string, hasta: string, ahora: Date = new Date()): AtajoPeriodo | null {
  if (!desde || !hasta) return null;
  const coincidencia = ATAJOS_PERIODO.find(({ valor }) => {
    const rango = rangoDeAtajo(valor, ahora);
    return rango.desde === desde && rango.hasta === hasta;
  });
  return coincidencia?.valor ?? null;
}

export function esAtajoPeriodo(valor: string | null): valor is AtajoPeriodo {
  return ATAJOS_PERIODO.some((atajo) => atajo.valor === valor);
}

export function atajoMarcado(atajoGuardado: string | null, desde: string, hasta: string, ahora: Date = new Date()): AtajoPeriodo | null {
  if (esAtajoPeriodo(atajoGuardado)) {
    const rango = rangoDeAtajo(atajoGuardado, ahora);
    if (rango.desde === desde && rango.hasta === hasta) return atajoGuardado;
  }
  return atajoDeRango(desde, hasta, ahora);
}
