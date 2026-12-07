import type { EstadoEnvio, TipoEnvio } from '../domain/estados';
import type { TipoHito } from '../domain/hitos';
import type { Modalidad } from '../domain/tarifas';

export type Rol = 'CLIENTE' | 'OPERADOR' | 'ADMIN';
export type Ambito = 'CLIENTE' | 'PERSONAL';

export function ambitoDeRol(rol: Rol): Ambito {
  return rol === 'CLIENTE' ? 'CLIENTE' : 'PERSONAL';
}
export type Transportista = 'MRW' | 'ZOOM';
export type EstadoPaquete = 'ESPERADO' | 'RECIBIDO';
export type MetodoPago = 'BINANCE' | 'PAGO_MOVIL' | 'TRANSFERENCIA' | 'MANUAL';
export type MonedaPago = 'USD' | 'BS';
export type EstadoPago = 'POR_CONFIRMAR' | 'CONFIRMADO' | 'RECHAZADO';

export interface DestinoEntrega {
  agencia: string;
  ciudad: string;
  estado: string;
}

export interface ReceptorEntrega {
  nombreCifrado: string;
  cedulaCifrada: string;
  telefonoCifrado: string;
}

export interface PerfilEntrega {
  receptor: ReceptorEntrega | null;
  destinos: Partial<Record<Transportista, DestinoEntrega>>;
}

export interface EventoCuenta {
  id: string;
  usuarioId: string;
  actorId: string | null;
  tipo: string;
  detalle: string;
  datos: Record<string, unknown> | null;
  creadoEn: Date;
}

export interface Usuario {
  id: string;
  nombre: string;
  cedulaCifrada: string;
  cedulaHuella: string;
  email: string;
  codigo: string;
  telefono: string;
  passwordHash: string;
  rol: Rol;
  activo: boolean;
  debeCambiarClave: boolean;
  sesionVersion: number;
  perfilEntrega: PerfilEntrega | null;
  creadoEn: Date;
}

export interface Paquete {
  id: string;
  envioId: string;
  prealertaOrigenId: string | null;
  trackingTexto: string;
  trackingNormalizado: string;
  estado: EstadoPaquete;
  pesoCentesimas: number | null;
  valorDeclaradoCentavos: number;
  fotoPath: string | null;
  avisadoEn: Date | null;
  avisadoPorId: string | null;
  recibidoPorId: string | null;
  recibidoEn: Date | null;
}

export interface PaqueteConEnvio {
  paquete: Paquete;
  envioTipo: TipoEnvio;
  envioEstado: EstadoEnvio;
  envioClienteId: string;
}

export interface EntregaGuardada {
  nombreCifrado: string | null;
  cedulaCifrada: string | null;
  telefonoCifrado: string | null;
  agencia: string | null;
  ciudad: string | null;
  estado: string | null;
}

export interface Envio {
  id: string;
  numero: number;
  tipo: TipoEnvio;
  clienteId: string;
  modalidad: Modalidad;
  transportista: Transportista;
  tienda: string;
  valorDeclaradoCentavos: number;
  estado: EstadoEnvio;
  pesoTotalCentesimas: number | null;
  pesoCobrableCentesimas: number | null;
  fleteCentavos: number | null;
  seguroCentavos: number | null;
  seguroManualCentavos: number | null;
  totalCentavos: number | null;
  entrega: EntregaGuardada;
  guiaVenezolana: string | null;
  guiaFotoPath: string | null;
  creadoEn: Date;
  actualizadoEn: Date;
  paquetes: Paquete[];
}

export interface Pago {
  id: string;
  envioId: string;
  montoUsdCentavos: number;
  moneda: MonedaPago;
  montoOriginalCentavos: number;
  metodo: MetodoPago;
  referencia: string | null;
  comprobantePath: string | null;
  estado: EstadoPago;
  motivoRechazo: string | null;
  tasaBcv: number | null;
  registradoPorId: string;
  confirmadoPorId: string | null;
  creadoEn: Date;
}

export interface Evento {
  id: string;
  envioId: string;
  actorId: string | null;
  tipo: string;
  detalle: string;
  datos: Record<string, unknown> | null;
  creadoEn: Date;
}

export interface TasaGuardada {
  fecha: string;
  bolivaresPorUsd: number;
  fuente: 'API' | 'MANUAL';
}

export type NuevoUsuario = Omit<Usuario, 'id' | 'creadoEn' | 'sesionVersion' | 'perfilEntrega'> & { perfilEntrega?: PerfilEntrega | null };
export type CambiosUsuario = Partial<Omit<Usuario, 'id' | 'creadoEn' | 'sesionVersion'>>;

export interface IntentoGuardado {
  cuenta: number;
  hasta: Date;
}

export interface NuevoPaquete {
  trackingTexto: string;
  trackingNormalizado: string;
  valorDeclaradoCentavos?: number;
  prealertaOrigenId?: string | null;
}

export interface NuevoEnvio {
  tipo?: TipoEnvio;
  estado?: EstadoEnvio;
  clienteId: string;
  modalidad: Modalidad;
  transportista: Transportista;
  tienda: string;
  valorDeclaradoCentavos: number;
  paquetes: NuevoPaquete[];
}

export interface FiltroEnvios {
  clienteId?: string;
  estados?: EstadoEnvio[];
  excluirEstados?: EstadoEnvio[];
  texto?: string;
  limite?: number;
}

export type CambiosEnvio = Partial<Omit<Envio, 'id' | 'creadoEn' | 'actualizadoEn' | 'paquetes' | 'entrega'>> & { entrega?: Partial<EntregaGuardada> };
export type CambiosPaquete = Partial<Omit<Paquete, 'id' | 'envioId'>>;
export type CambiosPago = Partial<Omit<Pago, 'id' | 'envioId' | 'creadoEn'>>;

export interface UsuarioRepository {
  crear(datos: NuevoUsuario): Promise<Usuario>;
  porId(id: string): Promise<Usuario | null>;
  porCedulaHuella(huella: string, ambito: Ambito): Promise<Usuario | null>;
  porTelefono(telefono: string, ambito: Ambito): Promise<Usuario | null>;
  porEmail(email: string, ambito: Ambito): Promise<Usuario | null>;
  porCodigo(codigo: string, ambito: Ambito): Promise<Usuario | null>;
  mayorCodigoDeClientes(): Promise<string | null>;
  porIds(ids: string[]): Promise<Usuario[]>;
  listar(roles?: Rol[]): Promise<Usuario[]>;
  actualizar(id: string, cambios: CambiosUsuario): Promise<Usuario>;
  renovarSesiones(id: string): Promise<Usuario>;
}

export interface Hito {
  id: string;
  paqueteId: string;
  tipo: TipoHito;
  creadoEn: Date;
}

export interface HitoRepository {
  agregar(paqueteIds: string[], tipo: TipoHito): Promise<void>;
  dePaquetes(paqueteIds: string[]): Promise<Map<string, Hito[]>>;
}

export interface EventoCuentaRepository {
  agregar(evento: Omit<EventoCuenta, 'id' | 'creadoEn'>): Promise<EventoCuenta>;
  deUsuario(usuarioId: string): Promise<EventoCuenta[]>;
}

export interface EnvioRepository {
  crear(datos: NuevoEnvio): Promise<Envio>;
  porId(id: string): Promise<Envio | null>;
  porIds(ids: string[]): Promise<Envio[]>;
  listar(filtro: FiltroEnvios): Promise<Envio[]>;
  porTracking(trackingNormalizado: string): Promise<Envio | null>;
  porPaqueteId(paqueteId: string): Promise<Envio | null>;
  porFotoPaquete(ruta: string): Promise<Envio | null>;
  paquetesPorOrigen(prealertaIds: string[]): Promise<PaqueteConEnvio[]>;
  actualizar(id: string, cambios: CambiosEnvio, estadoEsperado?: EstadoEnvio): Promise<Envio>;
  actualizarPaquete(id: string, cambios: CambiosPaquete, estadoEsperado?: EstadoPaquete): Promise<Paquete>;
  agregarPaquetes(envioId: string, paquetes: NuevoPaquete[]): Promise<Paquete[]>;
  moverPaquetes(paqueteIds: string[], nuevoEnvioId: string, origenes?: string[]): Promise<void>;
  agregarEvento(evento: Omit<Evento, 'id' | 'creadoEn'>): Promise<Evento>;
  eventosDe(envioId: string): Promise<Evento[]>;
  ultimaFechaDeEvento(envioIds: string[], tipo: string): Promise<Map<string, Date>>;
}

export interface PagoRepository {
  crear(datos: Omit<Pago, 'id' | 'creadoEn'>): Promise<Pago>;
  porId(id: string): Promise<Pago | null>;
  deEnvio(envioId: string): Promise<Pago[]>;
  deEnvios(envioIds: string[]): Promise<Pago[]>;
  porEstado(estado: EstadoPago): Promise<Pago[]>;
  actualizar(id: string, cambios: CambiosPago, estadoEsperado?: EstadoPago): Promise<Pago>;
}

export interface IntentoRepository {
  obtener(clave: string): Promise<IntentoGuardado | null>;
  guardar(clave: string, intento: IntentoGuardado): Promise<void>;
  borrar(clave: string): Promise<void>;
}

export interface ConfigRepository {
  obtener<T>(clave: string): Promise<T | null>;
  guardar(clave: string, valor: unknown): Promise<void>;
  tasaDeFecha(fecha: string): Promise<TasaGuardada | null>;
  ultimaTasa(): Promise<TasaGuardada | null>;
  guardarTasa(tasa: TasaGuardada): Promise<void>;
}

export interface Repositorios {
  usuarios: UsuarioRepository;
  eventosCuenta: EventoCuentaRepository;
  hitos: HitoRepository;
  envios: EnvioRepository;
  pagos: PagoRepository;
  config: ConfigRepository;
  intentos: IntentoRepository;
  enTransaccion<T>(trabajo: () => Promise<T>): Promise<T>;
}
