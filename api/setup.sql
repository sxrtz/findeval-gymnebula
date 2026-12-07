-- setup.sql — base de datos GymNebula (MariaDB / MySQL 8)
CREATE DATABASE IF NOT EXISTS gymnebula CHARACTER SET utf8mb4;
USE gymnebula;

CREATE TABLE IF NOT EXISTS usuarios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(150) NOT NULL UNIQUE,
  password VARCHAR(255) NOT NULL,   -- scrypt necesita ~104 chars (antes 64 para MD5)
  nombre VARCHAR(80) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'cliente'
);

CREATE TABLE IF NOT EXISTS clases (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(80) NOT NULL,
  aforo INT NOT NULL,
  plazas_libres INT NOT NULL,
  horario VARCHAR(40) NOT NULL
);

CREATE TABLE IF NOT EXISTS reservas (
  id INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id INT NOT NULL,
  clase_id INT NOT NULL,
  creada_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Contraseñas en MD5 (legado de la migración de 2021); son débiles A PROPÓSITO, para el
-- laboratorio y para demostrar la migración automática a scrypt al iniciar sesión (V7).
-- No se publican en el README (V17). En producción se forzaría un cambio en el primer acceso.
INSERT INTO usuarios (email, password, nombre, role) VALUES
  ('lucia@demo.cloud', MD5('123456'), 'Lucía Ferrer', 'cliente'),
  ('marta@demo.cloud', MD5('Gest2026'), 'Marta Ibáñez', 'admin'),
  ('pablo@demo.cloud', MD5('123456'), 'Pablo Sanz', 'cliente');

INSERT INTO clases (nombre, aforo, plazas_libres, horario) VALUES
  ('Spinning', 18, 6, 'Lu/Mi 18:00-19:00'),
  ('Yoga', 22, 14, 'Ma/Ju 10:00-11:00'),
  ('Crossfit', 16, 2, 'Lu-Vi 07:00-08:00'),
  ('Pilates', 20, 9, 'Sa 11:00-12:00');

INSERT INTO reservas (usuario_id, clase_id) VALUES (1,1), (1,2), (3,3), (2,1);
