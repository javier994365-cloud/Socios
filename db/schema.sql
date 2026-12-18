CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS socios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero_socio INTEGER NOT NULL UNIQUE CHECK (numero_socio > 0),
  numero_legajo TEXT,
  numero_acta TEXT,
  apellido TEXT,
  nombre TEXT,
  dni TEXT NOT NULL UNIQUE,
  sexo TEXT,
  fecha_nacimiento DATE,
  tipo_socio TEXT,
  domicilio TEXT,
  localidad TEXT,
  telefono TEXT,
  fecha_alta DATE,
  fecha_baja DATE,
  motivo_baja TEXT,
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (fecha_baja IS NULL OR fecha_alta IS NULL OR fecha_baja >= fecha_alta)
);

CREATE INDEX IF NOT EXISTS socios_apellido_nombre_idx ON socios (apellido, nombre);

CREATE TABLE IF NOT EXISTS usuarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username TEXT NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9._-]{3,50}$'),
  password_hash TEXT NOT NULL,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  role TEXT NOT NULL CHECK (role IN ('consulta', 'secretaria', 'administrador')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  session_version INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE usuarios DROP CONSTRAINT IF EXISTS usuarios_role_check;
ALTER TABLE usuarios ADD CONSTRAINT usuarios_role_check
  CHECK (role IN ('consulta', 'cobrador', 'secretaria', 'administrador'));

CREATE TABLE IF NOT EXISTS cuotas_anuales (
  anio SMALLINT PRIMARY KEY CHECK (anio BETWEEN 1900 AND 2200),
  importe NUMERIC(12, 2) NOT NULL CHECK (importe > 0),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS recibos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE,
  socio_id UUID NOT NULL REFERENCES socios(id),
  anio SMALLINT NOT NULL CHECK (anio BETWEEN 1900 AND 2200),
  fecha_pago DATE NOT NULL,
  importe_bimestre NUMERIC(12, 2) NOT NULL CHECK (importe_bimestre > 0),
  numero_socio INTEGER NOT NULL,
  dni TEXT NOT NULL,
  nombre_socio TEXT NOT NULL,
  telefono TEXT NOT NULL DEFAULT '',
  creado_por UUID NOT NULL REFERENCES usuarios(id),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE recibos ADD COLUMN IF NOT EXISTS telefono TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS pagos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  socio_id UUID NOT NULL REFERENCES socios(id),
  anio SMALLINT NOT NULL CHECK (anio BETWEEN 1900 AND 2200),
  periodo SMALLINT NOT NULL CHECK (periodo BETWEEN 1 AND 6),
  importe NUMERIC(12, 2) NOT NULL CHECK (importe > 0),
  fecha_pago DATE NOT NULL,
  recibo_id UUID NOT NULL REFERENCES recibos(id),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (socio_id, anio, periodo)
);

CREATE INDEX IF NOT EXISTS pagos_socio_anio_idx ON pagos (socio_id, anio);
CREATE INDEX IF NOT EXISTS pagos_recibo_idx ON pagos (recibo_id);

CREATE TABLE IF NOT EXISTS recibo_periodos (
  recibo_id UUID NOT NULL REFERENCES recibos(id),
  periodo SMALLINT NOT NULL CHECK (periodo BETWEEN 1 AND 6),
  estado TEXT NOT NULL CHECK (estado IN ('pagado', 'pendiente')),
  fecha_pago DATE,
  importe NUMERIC(12, 2) NOT NULL CHECK (importe > 0),
  PRIMARY KEY (recibo_id, periodo),
  CHECK ((estado = 'pagado' AND fecha_pago IS NOT NULL) OR (estado = 'pendiente' AND fecha_pago IS NULL))
);

CREATE TABLE IF NOT EXISTS rendiciones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE,
  cobrador_id UUID NOT NULL REFERENCES usuarios(id),
  estado TEXT NOT NULL DEFAULT 'presentada' CHECK (estado IN ('presentada', 'recibida')),
  total_esperado NUMERIC(12, 2) NOT NULL CHECK (total_esperado > 0),
  importe_recibido NUMERIC(12, 2),
  diferencia NUMERIC(12, 2),
  motivo_diferencia TEXT,
  presentado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  recibido_por UUID REFERENCES usuarios(id),
  recibido_en TIMESTAMPTZ,
  CHECK (
    (estado = 'presentada' AND importe_recibido IS NULL AND recibido_por IS NULL AND recibido_en IS NULL)
    OR
    (estado = 'recibida' AND importe_recibido IS NOT NULL AND recibido_por IS NOT NULL AND recibido_en IS NOT NULL)
  ),
  CHECK (estado = 'presentada' OR diferencia = 0 OR NULLIF(BTRIM(motivo_diferencia), '') IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS rendicion_pagos (
  rendicion_id UUID NOT NULL REFERENCES rendiciones(id),
  pago_id UUID NOT NULL UNIQUE REFERENCES pagos(id),
  PRIMARY KEY (rendicion_id, pago_id)
);

CREATE INDEX IF NOT EXISTS rendiciones_cobrador_estado_idx ON rendiciones (cobrador_id, estado);

CREATE TABLE IF NOT EXISTS maintenance_uploads (
  id UUID PRIMARY KEY,
  created_by UUID NOT NULL REFERENCES usuarios(id),
  file_name TEXT NOT NULL,
  file_size BIGINT NOT NULL CHECK (file_size > 0),
  chunk_count INTEGER NOT NULL CHECK (chunk_count > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS maintenance_upload_chunks (
  upload_id UUID NOT NULL REFERENCES maintenance_uploads(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL CHECK (chunk_index >= 0),
  data BYTEA NOT NULL,
  PRIMARY KEY (upload_id, chunk_index)
);