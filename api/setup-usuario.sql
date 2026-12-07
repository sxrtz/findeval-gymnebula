-- setup-usuario.sql — usuario de BD que usa la API (config.js -> DB.user / DB.password)
-- setup.sql crea el esquema pero no este usuario, y sin él la API recibe
-- "Access denied for user 'gymnebula'@'localhost'".
-- Ejecutar como root DESPUÉS de setup.sql:  mysql -u root < setup-usuario.sql
-- Privilegios mínimos: la API lee, inserta y solo puede ACTUALIZAR la columna password
-- (para migrar los hashes MD5 antiguos a scrypt al iniciar sesión, V7). No puede borrar,
-- ni alterar tablas, ni cambiar ninguna otra columna.
-- Host '127.0.0.1' y no 'localhost': la API conecta por TCP a 127.0.0.1 y, con skip-name-resolve
-- (lo usamos en el servidor), MariaDB no traduce esa IP a 'localhost', así que una cuenta
-- @'localhost' no casaría ("Host '127.0.0.1' is not allowed to connect").
CREATE USER IF NOT EXISTS 'gymnebula'@'127.0.0.1' IDENTIFIED BY 'GymNeb2026!';
GRANT SELECT, INSERT ON gymnebula.* TO 'gymnebula'@'127.0.0.1';
GRANT UPDATE (password) ON gymnebula.usuarios TO 'gymnebula'@'127.0.0.1';
DROP USER IF EXISTS 'gymnebula'@'localhost';
FLUSH PRIVILEGES;
