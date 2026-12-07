import ExcelJS from 'exceljs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { armarSalidas, textoDestino, validarPeriodo, type ClienteReporte, type EnvioSalidaFuente } from '../src/domain/reportes';
import { aExcelReporte, fechaExcelCucuta } from '../src/domain/reportesExcel';
import { generarPdfReporte } from '../src/pdf/reportesPdf';
import { PNG_MINIMO, crearEntorno, crearPersonalYEntrar, registrarCliente, type Entorno } from './ayudas';

const AHORA = new Date('2026-12-07T18:00:00.000Z');
const ANA: ClienteReporte = { id: 'c1', nombre: 'Ana Prueba', codigo: 'VENV-000001' };
const LUIS: ClienteReporte = { id: 'c2', nombre: 'Luis Prueba', codigo: 'VENV-000002' };
const SIN_DUENO: ClienteReporte = { id: 'sd', nombre: 'Sin dueño', codigo: '', sinDueno: true };

function salida(parcial: Partial<EnvioSalidaFuente> = {}): EnvioSalidaFuente {
  return {
    envioId: 'e1',
    numero: 12,
    envioTipo: 'CONSOLIDADO',
    envioEstado: 'DESPACHADO',
    transportista: 'ZOOM',
    guia: 'ZM-123',
    tieneFotoGuia: false,
    despachadoEn: '2026-12-07T15:00:00.000Z',
    pesoTotalKg: 4.5,
    destino: { agencia: 'Zoom Valencia Centro', ciudad: 'Valencia', estado: 'Carabobo' },
    cliente: ANA,
    paquetes: [
      { tracking: 'TRK-B', pesoKg: 2 },
      { tracking: 'TRK-A', pesoKg: 2.5 },
    ],
    ...parcial,
  };
}

async function filasExcel(buffer: Buffer): Promise<string[][]> {
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  const hoja = libro.worksheets[0]!;
  const filas: string[][] = [];
  hoja.eachRow((fila) => {
    const valores: string[] = [];
    for (let i = 1; i <= hoja.columnCount; i += 1) {
      const valor = fila.getCell(i).value;
      valores.push(valor === null || valor === undefined ? '' : String(valor));
    }
    filas.push(valores);
  });
  return filas;
}

describe('armarSalidas (T-18)', () => {
  it('caso feliz: lista envíos en ruta y entregados, del más reciente al más antiguo, con resumen que cuadra', () => {
    const reporte = armarSalidas(
      [
        salida(),
        salida({ envioId: 'e2', numero: 13, envioEstado: 'CERRADO', transportista: 'MRW', despachadoEn: '2026-12-07T20:00:00.000Z', cliente: LUIS, pesoTotalKg: null, paquetes: [{ tracking: 'TRK-C', pesoKg: 1.25 }] }),
      ],
      {},
      AHORA,
    );
    expect(reporte.tipo).toBe('salidas');
    expect(reporte.salidas.map((s) => s.numero), 'orden por fecha de salida').toEqual([13, 12]);
    expect(reporte.resumen).toEqual({ totalEnvios: 2, totalPaquetes: 3, pesoTotalKg: 5.75, porTransportista: { MRW: 1, ZOOM: 1 }, enRuta: 1, entregados: 1 });
    expect(reporte.salidas[1]!.paquetes.map((p) => p.tracking), 'trackings ordenados').toEqual(['TRK-A', 'TRK-B']);
    expect(reporte.salidas[0]!.etiquetaEtapa).toBe('Entregado');
    expect(reporte.salidas[1]!.destino).toEqual({ agencia: 'Zoom Valencia Centro', ciudad: 'Valencia', estado: 'Carabobo' });
  });

  it('deja fuera lo que no salió: prealertas, consolidados sin despachar, cancelados y sin dueño', () => {
    const reporte = armarSalidas(
      [
        salida({ envioId: 'a', envioTipo: 'ALERTA' }),
        salida({ envioId: 'b', envioEstado: 'PAGADO' }),
        salida({ envioId: 'c', envioEstado: 'CANCELADO' }),
        salida({ envioId: 'd', cliente: SIN_DUENO }),
        salida({ envioId: 'e', despachadoEn: null }),
      ],
      {},
      AHORA,
    );
    expect(reporte.salidas, 'ninguna salida válida').toHaveLength(0);
    expect(reporte.resumen.totalEnvios).toBe(0);
  });

  it('caso límite: sin envíos devuelve el resumen en cero', () => {
    const reporte = armarSalidas([], {}, AHORA);
    expect(reporte.resumen).toEqual({ totalEnvios: 0, totalPaquetes: 0, pesoTotalKg: 0, porTransportista: { MRW: 0, ZOOM: 0 }, enRuta: 0, entregados: 0 });
  });

  it('filtra por cliente, transportista, estado y periodo combinados', () => {
    const fuentes = [
      salida({ envioId: 'e1' }),
      salida({ envioId: 'e2', numero: 2, transportista: 'MRW' }),
      salida({ envioId: 'e3', numero: 3, cliente: LUIS }),
      salida({ envioId: 'e4', numero: 4, envioEstado: 'CERRADO' }),
      salida({ envioId: 'e5', numero: 5, despachadoEn: '2026-12-01T15:00:00.000Z' }),
    ];
    const reporte = armarSalidas(fuentes, { clienteId: 'c1', transportista: 'ZOOM', estadoSalida: 'EN_RUTA', desde: '2026-12-07', hasta: '2026-12-07' }, AHORA);
    expect(reporte.salidas.map((s) => s.envioId), 'solo la salida que cumple todo').toEqual(['e1']);
    expect(armarSalidas(fuentes, { desde: '2026-11-30', hasta: '2026-12-06' }, AHORA).salidas.map((s) => s.envioId), 'semana pasada').toEqual(['e5']);
  });

  it('el día se cuenta en hora de Cúcuta: un despacho a las 8:30 pm sale en ese día, no en el siguiente', () => {
    const nocturna = salida({ despachadoEn: '2026-12-08T01:30:00.000Z' });
    expect(armarSalidas([nocturna], { desde: '2026-12-07', hasta: '2026-12-07' }, AHORA).salidas, 'cuenta el 7').toHaveLength(1);
    expect(armarSalidas([nocturna], { desde: '2026-12-08', hasta: '2026-12-08' }, AHORA).salidas, 'no cuenta el 8').toHaveLength(0);
    const periodo = validarPeriodo({ desde: '2026-12-07', hasta: '2026-12-07' });
    expect(new Date(periodo.desdeMs!).toISOString()).toBe('2026-12-07T05:00:00.000Z');
    expect(new Date(periodo.hastaMs!).toISOString()).toBe('2026-12-08T04:59:59.999Z');
  });

  it('error: rechaza transportista, estado o periodo inválidos', () => {
    expect(() => armarSalidas([], { transportista: 'DHL' as 'MRW' }, AHORA)).toThrow(/Transportista/);
    expect(() => armarSalidas([], { estadoSalida: 'PAGADO' as 'EN_RUTA' }, AHORA)).toThrow(/Estado de salida/);
    expect(() => armarSalidas([], { desde: '2026-12-08', hasta: '2026-12-07' }, AHORA)).toThrow(/posterior/);
  });

  it('textoDestino arma agencia, ciudad y estado, y avisa cuando no hay destino', () => {
    expect(textoDestino({ agencia: 'MRW Chacao', ciudad: 'Caracas', estado: 'Miranda' })).toBe('MRW Chacao – Caracas, Miranda');
    expect(textoDestino({ agencia: null, ciudad: 'Caracas', estado: null })).toBe('Caracas');
    expect(textoDestino({ agencia: null, ciudad: null, estado: null })).toBe('Sin destino registrado');
  });
});

describe('PDF y Excel de salidas (T-19)', () => {
  it('Excel: una fila por paquete con fecha en hora Cúcuta, destino y sin datos sensibles', async () => {
    const reporte = armarSalidas([salida({ guia: null, tieneFotoGuia: true })], {}, AHORA);
    const filas = await filasExcel(await aExcelReporte(reporte));
    expect(filas[0], 'encabezados').toEqual([
      'Salida (hora Cúcuta)', 'Envío', 'Cliente', 'Casillero', 'Transportista', 'Guía', 'Agencia destino', 'Ciudad destino', 'Estado destino', 'Estado actual', 'Paquetes del envío', 'Peso envío (kg)', 'Tracking', 'Peso paquete (kg)',
    ]);
    expect(filas, 'encabezado + 2 paquetes').toHaveLength(3);
    expect(filas[1]!.slice(0, 10)).toEqual(['2026-12-07 10:00', 'Consolidación 000012', 'Ana Prueba', 'VENV-000001', 'Zoom', 'Ver foto de la guía', 'Zoom Valencia Centro', 'Valencia', 'Carabobo', 'En ruta']);
    expect(filas[1]![12]).toBe('TRK-A');
    expect(filas.flat().join(' ')).not.toMatch(/c[eé]dula|tel[eé]fono/i);
  });

  it('Excel sin resultados trae el encabezado y el aviso de sin resultados', async () => {
    const filas = await filasExcel(await aExcelReporte(armarSalidas([], {}, AHORA)));
    expect(filas).toHaveLength(2);
    expect(filas[1]![0]).toMatch(/Sin resultados/);
  });

  it('fechaExcelCucuta convierte a hora de Cúcuta y tolera vacíos', () => {
    expect(fechaExcelCucuta('2026-12-08T01:30:00.000Z')).toBe('2026-12-07 20:30');
    expect(fechaExcelCucuta(null)).toBe('');
    expect(fechaExcelCucuta('no-es-fecha')).toBe('');
  });

  it('PDF: se genera válido con datos y sin resultados', async () => {
    const conDatos = await generarPdfReporte(armarSalidas([salida()], {}, AHORA), 'Transportista: Zoom');
    const vacio = await generarPdfReporte(armarSalidas([], {}, AHORA));
    expect(conDatos.subarray(0, 4).toString()).toBe('%PDF');
    expect(vacio.subarray(0, 4).toString()).toBe('%PDF');
    expect(conDatos.length).toBeGreaterThan(vacio.length);
  });
});

describe('servicio y rutas de salidas (T-17, T-19)', () => {
  let entorno: Entorno;

  beforeEach(async () => {
    entorno = await crearEntorno();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function despacharUnEnvio(momentoDespacho: string) {
    const operador = await crearPersonalYEntrar(entorno, 'OPERADOR');
    const cliente = await registrarCliente(entorno, { nombre: 'Rosa Salida' });
    const tracking = `SAL-${Math.floor(Math.random() * 1e9)}`;
    const alerta = await cliente.agente.post('/api/envios').send({ trackings: [tracking], tienda: 'Shein', valoresUsd: [20] });
    await operador.agente.post('/api/staff/escaneo').send({ texto: tracking });
    const consolidado = await cliente.agente.post('/api/envios/consolidar').send({ paqueteIds: [alerta.body.envio.paquetes[0].id], modalidad: 'M1', transportista: 'ZOOM' });
    const envioId = consolidado.body.envio.id as string;
    const cotizado = await operador.agente.post(`/api/staff/envios/${envioId}/cotizar`).send({ pesoKg: 3 });
    const total = cotizado.body.envio.precio.totalCentavos as number;
    const pago = await cliente.agente
      .post(`/api/envios/${envioId}/pagos`)
      .field('metodo', 'BINANCE')
      .field('moneda', 'USD')
      .field('monto', (total / 100).toFixed(2))
      .field('referencia', 'BIN778899778899')
      .attach('archivo', PNG_MINIMO, { filename: 'p.png', contentType: 'image/png' });
    await operador.agente.post(`/api/staff/pagos/${pago.body.envio.pagos[0].id}/confirmar`);
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(momentoDespacho) });
    const despacho = await operador.agente.post(`/api/staff/envios/${envioId}/despachar`).field('guia', 'ZM-555666');
    expect(despacho.body.envio.estado, JSON.stringify(despacho.body)).toBe('DESPACHADO');
    return { operador, cliente, envioId, tracking };
  }

  it('T-17: la fecha de salida es la del despacho aunque el envío se modifique después', async () => {
    const { operador, envioId, tracking } = await despacharUnEnvio('2026-11-18T23:30:00.000Z');
    vi.setSystemTime(new Date('2026-11-25T14:00:00.000Z'));
    const entregado = await operador.agente.post(`/api/staff/envios/${envioId}/cerrar`);
    expect(entregado.status, JSON.stringify(entregado.body)).toBe(200);

    const respuesta = await entorno.contexto.reportes.generar({ id: 'op', rol: 'OPERADOR' }, 'salidas', { desde: '2026-11-18', hasta: '2026-11-18' });
    expect(respuesta.reporte.tipo).toBe('salidas');
    if (respuesta.reporte.tipo !== 'salidas') return;
    expect(respuesta.reporte.salidas, 'salió el 18 en hora Cúcuta').toHaveLength(1);
    const unica = respuesta.reporte.salidas[0]!;
    expect(unica.despachadoEn).toBe('2026-11-18T23:30:00.000Z');
    expect(unica.etapa).toBe('ENTREGADO');
    expect(unica.guia).toBe('ZM-555666');
    expect(unica.paquetes.map((p) => p.tracking)).toEqual([tracking]);

    const otroDia = await entorno.contexto.reportes.generar({ id: 'op', rol: 'OPERADOR' }, 'salidas', { desde: '2026-11-25', hasta: '2026-11-25' });
    expect(otroDia.reporte.tipo === 'salidas' && otroDia.reporte.salidas.length, 'no aparece el día que se entregó').toBe(0);
  });

  it('T-17: un envío despachado sin evento de despacho usa el hito En ruta como respaldo', async () => {
    const { envioId } = await despacharUnEnvio('2026-11-18T15:00:00.000Z');
    const repo = entorno.contexto.repos.envios;
    const original = repo.ultimaFechaDeEvento.bind(repo);
    repo.ultimaFechaDeEvento = async (ids, tipo) => {
      const mapa = await original(ids, tipo);
      mapa.delete(envioId);
      return mapa;
    };
    vi.setSystemTime(new Date('2026-11-26T15:00:00.000Z'));
    const respuesta = await entorno.contexto.reportes.generar({ id: 'op', rol: 'OPERADOR' }, 'salidas', {});
    expect(respuesta.reporte.tipo === 'salidas' && respuesta.reporte.salidas[0]!.despachadoEn).toBe('2026-11-18T15:00:00.000Z');
  });

  it('T-19: rutas de salidas exigen personal, filtran y entregan PDF y Excel con su nombre', async () => {
    const { operador, cliente } = await despacharUnEnvio('2026-11-19T14:00:00.000Z');
    vi.useRealTimers();

    expect((await cliente.agente.get('/api/staff/reportes/salidas')).status).toBe(401);
    expect((await entorno.agente().get('/api/staff/reportes/salidas.pdf')).status).toBe(401);

    const json = await operador.agente.get('/api/staff/reportes/salidas?desde=2026-11-19&hasta=2026-11-19&transportista=ZOOM&estadoSalida=EN_RUTA');
    expect(json.status, JSON.stringify(json.body)).toBe(200);
    expect(json.body.reporte.resumen.totalEnvios).toBe(1);
    expect(json.body.filtrosTexto).toBe('Transportista: Zoom · Estado: En ruta');

    const soloMrw = await operador.agente.get('/api/staff/reportes/salidas?transportista=MRW');
    expect(soloMrw.body.reporte.resumen.totalEnvios).toBe(0);
    expect((await operador.agente.get('/api/staff/reportes/salidas?transportista=DHL')).status).toBe(400);

    const pdf = await operador.agente.get('/api/staff/reportes/salidas.pdf?desde=2026-11-19&hasta=2026-11-19');
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-disposition']).toBe('attachment; filename="salidas-2026-11-19.pdf"');
    const excel = await operador.agente.get('/api/staff/reportes/salidas.xlsx').buffer(true).parse((res, callback) => {
      const trozos: Buffer[] = [];
      res.on('data', (trozo: Buffer) => trozos.push(trozo));
      res.on('end', () => callback(null, Buffer.concat(trozos)));
    });
    expect(excel.headers['content-disposition']).toBe('attachment; filename="salidas-2026-11-19.xlsx"');
    const filas = await filasExcel(excel.body as Buffer);
    expect(filas).toHaveLength(2);
    const texto = filas.flat().join(' ');
    expect(texto, 'sin cédula').not.toContain(cliente.datos.cedula);
    expect(texto, 'sin teléfono').not.toContain(cliente.datos.telefono);
    expect(texto, 'sin correo').not.toContain(cliente.datos.email);
  });
});
