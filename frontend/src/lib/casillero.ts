export interface FilaCasillero {
  etiqueta: string;
  valor: string;
}

export interface EntradaCasillero {
  codigo: string;
  nombre: string;
  direccion: string;
  whatsapp: string;
}

export const UBICACION_CASILLERO = {
  ciudad: 'Cúcuta',
  municipio: 'Cúcuta',
  departamento: 'Norte de Santander',
  pais: 'Colombia',
  codigoPostal: '540006',
} as const;

function exigirTexto(valor: string, campo: string): string {
  const limpio = typeof valor === 'string' ? valor.trim() : '';
  if (!limpio) throw new Error(`Falta ${campo} para armar la dirección del casillero.`);
  return limpio;
}

export function telefonoInternacional(whatsapp: string): string {
  const digitos = exigirTexto(whatsapp, 'el teléfono').replace(/\D/g, '');
  if (digitos.length < 10 || digitos.length > 15) throw new Error('El teléfono del casillero no es válido.');
  return `+${digitos}`;
}

export function armarFilasCasillero(entrada: EntradaCasillero): FilaCasillero[] {
  const codigo = exigirTexto(entrada.codigo, 'el número de casillero');
  const nombre = exigirTexto(entrada.nombre, 'el nombre');
  const filas: FilaCasillero[] = [
    { etiqueta: 'Nombre', valor: `${codigo} - ${nombre}` },
    { etiqueta: 'Dirección', valor: exigirTexto(entrada.direccion, 'la dirección') },
    { etiqueta: 'Ciudad', valor: UBICACION_CASILLERO.ciudad },
    { etiqueta: 'Municipio', valor: UBICACION_CASILLERO.municipio },
    { etiqueta: 'Departamento', valor: UBICACION_CASILLERO.departamento },
    { etiqueta: 'País', valor: UBICACION_CASILLERO.pais },
    { etiqueta: 'Código postal', valor: UBICACION_CASILLERO.codigoPostal },
    { etiqueta: 'Teléfono', valor: telefonoInternacional(entrada.whatsapp) },
  ];
  if (filas.some((fila) => !fila.valor)) throw new Error('La dirección del casillero quedó incompleta.');
  return filas;
}

export function textoCasillero(filas: FilaCasillero[]): string {
  if (filas.length === 0) throw new Error('No hay datos del casillero para copiar.');
  return filas.map((fila) => `${fila.etiqueta}: ${fila.valor}`).join('\n');
}
