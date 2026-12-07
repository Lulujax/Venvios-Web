import { describe, expect, it } from 'vitest';
import { armarFilasCasillero, telefonoInternacional, textoCasillero } from '../src/lib/casillero';

const ENTRADA = {
  codigo: 'VENV-123456',
  nombre: 'Ana Pérez',
  direccion: 'Av. 3 Calle 8-03, Piso 2, Local 2, Barrio Latino, Frente al Parque P. Nacional',
  whatsapp: '573237968740',
};

describe('dirección del casillero', () => {
  it('arma todas las filas en el orden que piden las apps de compra', () => {
    const filas = armarFilasCasillero(ENTRADA);
    expect(filas.map((fila) => fila.etiqueta), 'orden de las filas').toEqual([
      'Nombre',
      'Dirección',
      'Ciudad',
      'Municipio',
      'Departamento',
      'País',
      'Código postal',
      'Teléfono',
    ]);
    expect(filas[0]!.valor, 'nombre con casillero').toBe('VENV-123456 - Ana Pérez');
    expect(filas.find((fila) => fila.etiqueta === 'Código postal')!.valor).toBe('540006');
    expect(filas.find((fila) => fila.etiqueta === 'Departamento')!.valor).toBe('Norte de Santander');
    expect(filas.find((fila) => fila.etiqueta === 'Teléfono')!.valor).toBe('+573237968740');
  });

  it('el texto de copiar todo trae una línea por dato', () => {
    const texto = textoCasillero(armarFilasCasillero(ENTRADA));
    expect(texto.split('\n'), 'líneas del texto copiado').toHaveLength(8);
    expect(texto).toContain('Ciudad: Cúcuta');
    expect(texto.startsWith('Nombre: VENV-123456 - Ana Pérez')).toBe(true);
  });

  it('limpia espacios y símbolos del teléfono (caso límite)', () => {
    expect(telefonoInternacional(' +57 323 796 8740 ')).toBe('+573237968740');
    expect(armarFilasCasillero({ ...ENTRADA, nombre: '  Ana Pérez  ' })[0]!.valor).toBe('VENV-123456 - Ana Pérez');
  });

  it('falla si falta el casillero, el nombre o la dirección', () => {
    expect(() => armarFilasCasillero({ ...ENTRADA, codigo: '' })).toThrow('número de casillero');
    expect(() => armarFilasCasillero({ ...ENTRADA, nombre: '   ' })).toThrow('nombre');
    expect(() => armarFilasCasillero({ ...ENTRADA, direccion: '' })).toThrow('dirección');
  });

  it('falla con un teléfono inválido o sin filas para copiar', () => {
    expect(() => telefonoInternacional('12345')).toThrow('no es válido');
    expect(() => textoCasillero([])).toThrow('No hay datos');
  });
});
