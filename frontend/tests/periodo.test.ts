import { describe, expect, it } from 'vitest';
import { ATAJOS_PERIODO, atajoDeRango, atajoMarcado, esAtajoPeriodo, fechaLocal, rangoDeAtajo } from '../src/lib/periodo';

const MIERCOLES = new Date(2026, 11, 9, 10, 0);
const LUNES = new Date(2026, 11, 7, 8, 0);
const DOMINGO = new Date(2026, 11, 13, 22, 0);
const PRIMERO_DE_MES = new Date(2026, 11, 1, 9, 0);
const ENERO = new Date(2027, 0, 15, 9, 0);

describe('atajos de periodo (T-16)', () => {
  it('caso feliz: hoy, ayer, esta semana, este mes y mes pasado desde un miércoles', () => {
    expect(rangoDeAtajo('hoy', MIERCOLES)).toEqual({ desde: '2026-12-09', hasta: '2026-12-09' });
    expect(rangoDeAtajo('ayer', MIERCOLES)).toEqual({ desde: '2026-12-08', hasta: '2026-12-08' });
    expect(rangoDeAtajo('semana', MIERCOLES), 'desde el lunes').toEqual({ desde: '2026-12-07', hasta: '2026-12-09' });
    expect(rangoDeAtajo('mes', MIERCOLES)).toEqual({ desde: '2026-12-01', hasta: '2026-12-09' });
    expect(rangoDeAtajo('mes-pasado', MIERCOLES)).toEqual({ desde: '2026-11-01', hasta: '2026-11-30' });
    expect(rangoDeAtajo('ultimos-30', MIERCOLES)).toEqual({ desde: '2026-11-09', hasta: '2026-12-09' });
  });

  it('caso límite: un lunes la semana es solo hoy y un domingo abarca de lunes a domingo', () => {
    expect(rangoDeAtajo('semana', LUNES)).toEqual({ desde: '2026-12-07', hasta: '2026-12-07' });
    expect(rangoDeAtajo('semana', DOMINGO)).toEqual({ desde: '2026-12-07', hasta: '2026-12-13' });
  });

  it('caso límite: el día 1 «ayer» cae en el mes anterior y en enero el mes pasado es diciembre del año anterior', () => {
    expect(rangoDeAtajo('ayer', PRIMERO_DE_MES)).toEqual({ desde: '2026-11-30', hasta: '2026-11-30' });
    expect(rangoDeAtajo('mes', PRIMERO_DE_MES)).toEqual({ desde: '2026-12-01', hasta: '2026-12-01' });
    expect(rangoDeAtajo('mes-pasado', ENERO)).toEqual({ desde: '2026-12-01', hasta: '2026-12-31' });
  });

  it('reconoce qué atajo está elegido según Desde y Hasta', () => {
    expect(atajoDeRango('2026-12-07', '2026-12-09', MIERCOLES)).toBe('semana');
    expect(atajoDeRango('2026-11-01', '2026-11-30', MIERCOLES)).toBe('mes-pasado');
    expect(atajoDeRango('2026-12-02', '2026-12-05', MIERCOLES), 'rango a mano').toBeNull();
    expect(atajoDeRango('', '', MIERCOLES), 'sin periodo').toBeNull();
  });

  it('todos los atajos tienen etiqueta y dan un rango válido', () => {
    for (const atajo of ATAJOS_PERIODO) {
      const rango = rangoDeAtajo(atajo.valor, MIERCOLES);
      expect(rango.desde <= rango.hasta, atajo.etiqueta).toBe(true);
    }
  });

  it('error: rechaza una fecha inválida o un atajo desconocido', () => {
    expect(() => fechaLocal(new Date('no-es-fecha'))).toThrow(/no es válida/);
    expect(() => rangoDeAtajo('trimestre' as 'hoy', MIERCOLES)).toThrow(/desconocido/);
  });

  it('marca el atajo tocado aunque otro dé las mismas fechas (un lunes, semana = hoy)', () => {
    expect(atajoMarcado('semana', '2026-12-07', '2026-12-07', LUNES)).toBe('semana');
    expect(atajoMarcado('hoy', '2026-12-07', '2026-12-07', LUNES)).toBe('hoy');
    expect(atajoMarcado('mes', '2026-12-01', '2026-12-01', PRIMERO_DE_MES), 'día 1: este mes = hoy').toBe('mes');
  });

  it('caso límite: sin atajo guardado, o si se cambiaron las fechas a mano, deduce por las fechas', () => {
    expect(atajoMarcado(null, '2026-12-07', '2026-12-09', MIERCOLES)).toBe('semana');
    expect(atajoMarcado('semana', '2026-12-02', '2026-12-09', MIERCOLES), 'fechas editadas').toBeNull();
    expect(atajoMarcado('semana', '', '', MIERCOLES), 'sin periodo').toBeNull();
  });

  it('error: ignora un atajo guardado desconocido o quitado (60 y 90 días)', () => {
    expect(esAtajoPeriodo('ultimos-60')).toBe(false);
    expect(esAtajoPeriodo('ultimos-90')).toBe(false);
    expect(ATAJOS_PERIODO.map((atajo) => atajo.etiqueta)).not.toContain('Últimos 60 días');
    expect(atajoMarcado('ultimos-90', '2026-12-09', '2026-12-09', MIERCOLES)).toBe('hoy');
  });
});
