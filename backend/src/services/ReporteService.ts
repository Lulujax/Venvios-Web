import { esPrealertaReal, type EstadoEnvio } from '../domain/estados';
import {
  ETAPAS_INVENTARIO,
  ETAPAS_SALIDA,
  ETIQUETAS_ETAPA,
  TIPOS_REPORTE,
  TRANSPORTISTAS_SALIDA,
  armarEstadoDeCuenta,
  armarInventario,
  armarPrealertasPendientes,
  armarSalidas,
  validarPeriodo,
  type ClienteReporte,
  type EnvioSalidaFuente,
  type EtapaInventario,
  type EtapaSalida,
  type TransportistaSalida,
  type PaqueteDeOrigen,
  type PaqueteFuente,
  type PaqueteSinOrigenFuente,
  type PrealertaFuente,
  type ReporteGenerado,
  type TipoReporte,
} from '../domain/reportes';
import { aExcelReporte } from '../domain/reportesExcel';
import { generarPdfReporte } from '../pdf/reportesPdf';
import type { Envio, Hito, Repositorios, Usuario } from '../repositories/tipos';
import { AppError } from '../utils/errors';
import { logger } from '../utils/logger';
import { TELEFONO_SIN_ASIGNAR, esPersonal, type Actor } from './EnvioService';

export interface ConsultaReporte {
  clienteId?: string;
  etapa?: EtapaInventario;
  minDias?: number;
  soloSinAvisar?: boolean;
  transportista?: TransportistaSalida;
  estadoSalida?: EtapaSalida;
  desde?: string;
  hasta?: string;
}

export interface ClienteFiltroVista {
  id: string;
  nombre: string;
  codigo: string;
}

export interface RespuestaReporte {
  reporte: ReporteGenerado;
  clienteFiltro: ClienteFiltroVista | null;
  filtrosTexto: string;
}

const ESTADOS_FISICOS_BODEGA: EstadoEnvio[] = [
  'RECIBIDO_PARCIAL',
  'RECIBIDO_COMPLETO',
  'POR_CONSOLIDAR',
  'POR_PAGAR',
  'POR_CONFIRMAR',
  'PAGADO',
];

const ESTADOS_ACTIVOS_PREALERTAS: EstadoEnvio[] = ['PREALERTADO', 'RECIBIDO_PARCIAL'];

const ESTADOS_SALIDA: EstadoEnvio[] = ['DESPACHADO', 'CERRADO'];

const NOMBRE_TRANSPORTISTA: Record<TransportistaSalida, string> = { MRW: 'MRW', ZOOM: 'Zoom' };

const ESTADOS_SIN_ORIGEN: EstadoEnvio[] = [
  'RECIBIDO_PARCIAL',
  'RECIBIDO_COMPLETO',
  'POR_CONSOLIDAR',
  'POR_PAGAR',
  'POR_CONFIRMAR',
  'PAGADO',
  'DESPACHADO',
  'CERRADO',
];

export class ReporteService {
  constructor(
    private readonly repos: Repositorios,
    private readonly reloj: () => Date = () => new Date(),
  ) {}

  private exigirPersonal(actor: Actor): void {
    if (!esPersonal(actor)) throw AppError.forbidden();
  }

  private validarTipo(tipo: string): TipoReporte {
    if (!(TIPOS_REPORTE as readonly string[]).includes(tipo)) {
      throw AppError.badRequest('Tipo de reporte no válido.', 'TIPO_REPORTE_INVALIDO');
    }
    return tipo as TipoReporte;
  }

  private async validarClienteFiltro(clienteId: string | undefined): Promise<ClienteFiltroVista | null> {
    if (!clienteId) return null;
    const usuario = await this.repos.usuarios.porId(clienteId);
    if (!usuario || usuario.rol !== 'CLIENTE' || usuario.telefono === TELEFONO_SIN_ASIGNAR) {
      throw AppError.notFound('El cliente no existe.');
    }
    return { id: usuario.id, nombre: usuario.nombre, codigo: usuario.codigo };
  }

  private validarConsulta(tipo: TipoReporte, consulta: ConsultaReporte) {
    validarPeriodo({ desde: consulta.desde, hasta: consulta.hasta });
    if (consulta.etapa !== undefined && !(ETAPAS_INVENTARIO as readonly string[]).includes(consulta.etapa)) {
      throw AppError.badRequest('Etapa de inventario no válida.');
    }
    if (consulta.minDias !== undefined && (!Number.isInteger(consulta.minDias) || consulta.minDias < 1)) {
      throw AppError.badRequest('Los días mínimos en bodega deben ser un entero positivo.');
    }
    if (consulta.transportista !== undefined && !(TRANSPORTISTAS_SALIDA as readonly string[]).includes(consulta.transportista)) {
      throw AppError.badRequest('Transportista no válido.');
    }
    if (consulta.estadoSalida !== undefined && !(ETAPAS_SALIDA as readonly string[]).includes(consulta.estadoSalida)) {
      throw AppError.badRequest('Estado de salida no válido.');
    }
    if (tipo === 'estado-de-cuenta' && !consulta.clienteId) {
      throw AppError.badRequest('Elige un cliente para generar el estado de cuenta.', 'CLIENTE_REQUERIDO');
    }
  }

  private textoFiltros(tipo: TipoReporte, consulta: ConsultaReporte, clienteFiltro: ClienteFiltroVista | null): string {
    const partes: string[] = [];
    if (clienteFiltro && tipo !== 'estado-de-cuenta') {
      partes.push(`Cliente: ${clienteFiltro.nombre} (${clienteFiltro.codigo})`);
    }
    if (tipo === 'inventario') {
      if (consulta.etapa) partes.push(`Etapa: ${ETIQUETAS_ETAPA[consulta.etapa]}`);
      if (consulta.minDias) partes.push(`${consulta.minDias} días o más en bodega`);
      if (consulta.soloSinAvisar) partes.push('Solo sin avisar');
    }
    if (tipo === 'salidas') {
      if (consulta.transportista) partes.push(`Transportista: ${NOMBRE_TRANSPORTISTA[consulta.transportista]}`);
      if (consulta.estadoSalida) partes.push(`Estado: ${ETIQUETAS_ETAPA[consulta.estadoSalida]}`);
    }
    return partes.join(' · ');
  }

  private async mapaClientes(ids: string[]): Promise<Map<string, ClienteReporte>> {
    const usuarios = await this.repos.usuarios.porIds(ids);
    const mapa = new Map<string, ClienteReporte>();
    for (const u of usuarios) {
      const sinDueno = u.telefono === TELEFONO_SIN_ASIGNAR;
      mapa.set(u.id, {
        id: u.id,
        nombre: sinDueno ? 'Sin dueño' : u.nombre,
        codigo: sinDueno ? '' : u.codigo,
        sinDueno,
      });
    }
    return mapa;
  }

  private async mapaOrigenes(envios: Envio[]): Promise<Map<string, { id: string; tienda: string; fecha: Date }>> {
    const mapa = new Map<string, { id: string; tienda: string; fecha: Date }>();
    const conocidos = new Map<string, Envio>(envios.map((e) => [e.id, e]));
    const faltantes = new Set<string>();
    for (const envio of envios) {
      for (const p of envio.paquetes) {
        if (!p.prealertaOrigenId) continue;
        const local = conocidos.get(p.prealertaOrigenId);
        if (local) mapa.set(local.id, { id: local.id, tienda: local.tienda, fecha: local.creadoEn });
        else faltantes.add(p.prealertaOrigenId);
      }
    }
    if (faltantes.size > 0) {
      const cargados = await this.repos.envios.porIds([...faltantes]);
      for (const e of cargados) mapa.set(e.id, { id: e.id, tienda: e.tienda, fecha: e.creadoEn });
    }
    return mapa;
  }

  private convertirPaquetesFuente(
    envios: Envio[],
    clientes: Map<string, ClienteReporte>,
    origenes: Map<string, { id: string; tienda: string; fecha: Date }>,
    hitos: Map<string, Hito[]> = new Map(),
  ): PaqueteFuente[] {
    const fuentes: PaqueteFuente[] = [];
    for (const envio of envios) {
      const cliente = clientes.get(envio.clienteId);
      if (!cliente) continue;
      for (const p of envio.paquetes) {
        const origen = p.prealertaOrigenId ? (origenes.get(p.prealertaOrigenId) ?? null) : null;
        const hitoEntrega = (hitos.get(p.id) ?? []).find((h) => h.tipo === 'ENTREGADO');
        fuentes.push({
          paqueteId: p.id,
          tracking: p.trackingTexto,
          paqueteEstado: p.estado,
          pesoKg: p.pesoCentesimas === null ? null : p.pesoCentesimas / 100,
          recibidoEn: p.recibidoEn,
          avisado: Boolean(p.avisadoEn),
          tieneFoto: Boolean(p.fotoPath),
          envioId: envio.id,
          envioNumero: envio.numero,
          envioTipo: envio.tipo,
          envioEstado: envio.estado,
          envioTienda: envio.tienda,
          envioTransportista: envio.transportista,
          envioPesoTotalKg: envio.pesoTotalCentesimas === null ? null : envio.pesoTotalCentesimas / 100,
          envioCreadoEn: envio.creadoEn,
          envioActualizadoEn: envio.actualizadoEn,
          entregadoEn: hitoEntrega?.creadoEn ?? envio.actualizadoEn,
          prealertaOrigen: origen,
          cliente,
        });
      }
    }
    return fuentes;
  }

  private async construirPrealertasFuente(
    alertas: Envio[],
    clientes: Map<string, ClienteReporte>,
    sinDuenoId: string | null,
  ): Promise<PrealertaFuente[]> {
    const reales = alertas.filter((a) => esPrealertaReal(a));
    if (reales.length === 0) return [];
    const hijos = await this.repos.envios.paquetesPorOrigen(reales.map((a) => a.id));
    const porOrigen = new Map<string, PaqueteDeOrigen[]>();
    for (const { paquete, envioTipo, envioEstado, envioClienteId } of hijos) {
      const origenId = paquete.prealertaOrigenId;
      if (!origenId) continue;
      const lista = porOrigen.get(origenId) ?? [];
      lista.push({
        paqueteId: paquete.id,
        tracking: paquete.trackingTexto,
        paqueteEstado: paquete.estado,
        envioTipo,
        envioEstado,
        sinDueno: sinDuenoId !== null && envioClienteId === sinDuenoId,
      });
      porOrigen.set(origenId, lista);
    }
    const resultado: PrealertaFuente[] = [];
    for (const alerta of reales) {
      const cliente = clientes.get(alerta.clienteId);
      if (!cliente || cliente.sinDueno) continue;
      resultado.push({
        envioId: alerta.id,
        tienda: alerta.tienda,
        fechaAviso: alerta.creadoEn,
        cliente,
        paquetesDeOrigen: porOrigen.get(alerta.id) ?? [],
      });
    }
    return resultado;
  }

  private async generarInventario(consulta: ConsultaReporte, ahora: Date) {
    const envios = await this.repos.envios.listar({
      clienteId: consulta.clienteId,
      estados: ESTADOS_FISICOS_BODEGA,
    });
    const [clientes, origenes] = await Promise.all([
      this.mapaClientes(envios.map((e) => e.clienteId)),
      this.mapaOrigenes(envios),
    ]);
    const fuentes = this.convertirPaquetesFuente(envios, clientes, origenes);
    return armarInventario(fuentes, consulta, ahora);
  }

  private async generarPrealertasPendientes(consulta: ConsultaReporte, ahora: Date) {
    const [alertas, paraSinOrigen, sinDuenoUsuario] = await Promise.all([
      this.repos.envios.listar({ clienteId: consulta.clienteId, estados: ESTADOS_ACTIVOS_PREALERTAS }),
      this.repos.envios.listar({ clienteId: consulta.clienteId, estados: ESTADOS_SIN_ORIGEN }),
      this.repos.usuarios.porTelefono(TELEFONO_SIN_ASIGNAR, 'CLIENTE'),
    ]);
    const clientes = await this.mapaClientes(alertas.map((a) => a.clienteId));
    const prealertas = await this.construirPrealertasFuente(alertas, clientes, sinDuenoUsuario?.id ?? null);
    const sinOrigen: PaqueteSinOrigenFuente[] = [];
    for (const envio of paraSinOrigen) {
      const sinDueno = sinDuenoUsuario !== null && envio.clienteId === sinDuenoUsuario.id;
      for (const p of envio.paquetes) {
        if (p.prealertaOrigenId !== null) continue;
        sinOrigen.push({
          paqueteId: p.id,
          clienteId: envio.clienteId,
          fechaReferencia: p.recibidoEn ?? envio.creadoEn,
          paqueteEstado: p.estado,
          envioTipo: envio.tipo,
          envioEstado: envio.estado,
          envioTienda: envio.tienda,
          sinDueno,
        });
      }
    }
    return armarPrealertasPendientes(prealertas, sinOrigen, consulta, ahora);
  }

  private async generarEstadoCuenta(cliente: ClienteFiltroVista, consulta: ConsultaReporte, ahora: Date) {
    const envios = await this.repos.envios.listar({
      clienteId: cliente.id,
      excluirEstados: ['CANCELADO', 'ARCHIVADO'],
    });
    const conPeriodo = Boolean(consulta.desde || consulta.hasta);
    const idsCerrados = conPeriodo
      ? envios.filter((e) => e.estado === 'CERRADO').flatMap((e) => e.paquetes.map((p) => p.id))
      : [];
    const [origenes, hitos, sinDuenoUsuario] = await Promise.all([
      this.mapaOrigenes(envios),
      idsCerrados.length > 0 ? this.repos.hitos.dePaquetes(idsCerrados) : Promise.resolve(new Map<string, Hito[]>()),
      this.repos.usuarios.porTelefono(TELEFONO_SIN_ASIGNAR, 'CLIENTE'),
    ]);
    const clienteReporte: ClienteReporte = { id: cliente.id, nombre: cliente.nombre, codigo: cliente.codigo, sinDueno: false };
    const clientes = new Map<string, ClienteReporte>([[cliente.id, clienteReporte]]);
    const alertasPendientes = envios.filter((e) => e.tipo === 'ALERTA' && ESTADOS_ACTIVOS_PREALERTAS.includes(e.estado));
    const prealertas = await this.construirPrealertasFuente(alertasPendientes, clientes, sinDuenoUsuario?.id ?? null);
    const fuentes = this.convertirPaquetesFuente(envios, clientes, origenes, hitos);
    return armarEstadoDeCuenta(clienteReporte, prealertas, fuentes, { desde: consulta.desde, hasta: consulta.hasta }, ahora);
  }

  private async fechasDeSalida(envios: Envio[]): Promise<Map<string, Date>> {
    const ids = envios.map((e) => e.id);
    const fechas = await this.repos.envios.ultimaFechaDeEvento(ids, 'DESPACHO');
    const sinEvento = envios.filter((e) => !fechas.has(e.id));
    if (sinEvento.length === 0) return fechas;
    logger.warn('Envíos despachados sin evento de despacho, se usa el hito En ruta', { cantidad: sinEvento.length });
    const hitos = await this.repos.hitos.dePaquetes(sinEvento.flatMap((e) => e.paquetes.map((p) => p.id)));
    for (const envio of sinEvento) {
      const enRuta = envio.paquetes
        .flatMap((p) => hitos.get(p.id) ?? [])
        .filter((h) => h.tipo === 'EN_RUTA')
        .map((h) => h.creadoEn.getTime());
      fechas.set(envio.id, enRuta.length > 0 ? new Date(Math.max(...enRuta)) : envio.actualizadoEn);
    }
    return fechas;
  }

  private async generarSalidas(consulta: ConsultaReporte, ahora: Date) {
    const envios = (await this.repos.envios.listar({ clienteId: consulta.clienteId, estados: ESTADOS_SALIDA })).filter((e) => e.tipo === 'CONSOLIDADO');
    const [clientes, fechas] = await Promise.all([this.mapaClientes(envios.map((e) => e.clienteId)), this.fechasDeSalida(envios)]);
    const fuentes: EnvioSalidaFuente[] = [];
    for (const envio of envios) {
      const cliente = clientes.get(envio.clienteId);
      if (!cliente) continue;
      fuentes.push({
        envioId: envio.id,
        numero: envio.numero,
        envioTipo: envio.tipo,
        envioEstado: envio.estado,
        transportista: envio.transportista,
        guia: envio.guiaVenezolana,
        tieneFotoGuia: Boolean(envio.guiaFotoPath),
        despachadoEn: fechas.get(envio.id) ?? null,
        pesoTotalKg: envio.pesoTotalCentesimas === null ? null : envio.pesoTotalCentesimas / 100,
        destino: { agencia: envio.entrega.agencia, ciudad: envio.entrega.ciudad, estado: envio.entrega.estado },
        cliente,
        paquetes: envio.paquetes.map((p) => ({ tracking: p.trackingTexto, pesoKg: p.pesoCentesimas === null ? null : p.pesoCentesimas / 100 })),
      });
    }
    logger.info('Armando reporte de salidas', { envios: fuentes.length });
    return armarSalidas(fuentes, consulta, ahora);
  }

  private nombreBaseArchivo(tipo: TipoReporte, clienteFiltro: ClienteFiltroVista | null, ahora: Date): string {
    const fecha = ahora.toISOString().slice(0, 10);
    if (tipo === 'estado-de-cuenta') {
      const casillero = (clienteFiltro?.codigo ?? 'cliente').replace(/[^A-Za-z0-9-]/g, '') || 'cliente';
      return `estado-de-cuenta-${casillero}-${fecha}`;
    }
    return `${tipo}-${fecha}`;
  }

  async generar(actor: Actor, tipoCrudo: string, consulta: ConsultaReporte = {}): Promise<RespuestaReporte> {
    this.exigirPersonal(actor);
    const tipo = this.validarTipo(tipoCrudo);
    this.validarConsulta(tipo, consulta);
    const clienteFiltro = await this.validarClienteFiltro(consulta.clienteId);
    const ahora = this.reloj();

    let reporte: ReporteGenerado;
    if (tipo === 'inventario') reporte = await this.generarInventario(consulta, ahora);
    else if (tipo === 'prealertas-pendientes') reporte = await this.generarPrealertasPendientes(consulta, ahora);
    else if (tipo === 'salidas') reporte = await this.generarSalidas(consulta, ahora);
    else reporte = await this.generarEstadoCuenta(clienteFiltro!, consulta, ahora);

    const filtrosTexto = this.textoFiltros(tipo, consulta, clienteFiltro);
    logger.info('Reporte generado', { actor: actor.id, tipo });
    return { reporte, clienteFiltro, filtrosTexto };
  }

  async generarPdf(actor: Actor, tipoCrudo: string, consulta: ConsultaReporte = {}): Promise<{ nombre: string; buffer: Buffer }> {
    const { reporte, clienteFiltro, filtrosTexto } = await this.generar(actor, tipoCrudo, consulta);
    const buffer = await generarPdfReporte(reporte, filtrosTexto);
    const nombre = `${this.nombreBaseArchivo(reporte.tipo, clienteFiltro, new Date(reporte.generadoEn))}.pdf`;
    logger.info('PDF de reporte generado', { actor: actor.id, tipo: reporte.tipo });
    return { nombre, buffer };
  }

  async generarExcel(actor: Actor, tipoCrudo: string, consulta: ConsultaReporte = {}): Promise<{ nombre: string; buffer: Buffer }> {
    const { reporte, clienteFiltro } = await this.generar(actor, tipoCrudo, consulta);
    const buffer = await aExcelReporte(reporte);
    const nombre = `${this.nombreBaseArchivo(reporte.tipo, clienteFiltro, new Date(reporte.generadoEn))}.xlsx`;
    logger.info('Excel de reporte generado', { actor: actor.id, tipo: reporte.tipo });
    return { nombre, buffer };
  }
}
